import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const DIR = "docs/pending/active-owner-meetings";
const read = (path: string) => readFileSync(path, "utf8");
const capture = (name: string) => read(`${DIR}/live-capture/${name}.sql`).trim();
const OWNER = "20000000-0000-4000-8000-000000000001";
const OTHER_OWNER = "20000000-0000-4000-8000-000000000002";
const ADMIN = "98bd6696-4018-4965-b645-0471c5ae3925";
const HOME = "e0fc2763-1186-4b5a-9866-2bd9ff86f55d";
const FUTURE_HOME = "10000000-0000-4000-8000-000000000001";
const PROGRAM = "c4f09fc4-7c10-4f35-964d-ed183d7691d7";
const CODES = ["A60", "A61", "A62", "A63", "A64", "A65"];
let db: PGlite;
let clocksBefore = "";

const as = (uid: string | null) => db.query("SELECT set_config('test.uid',$1,false)", [uid ?? ""]);
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const count = async (sql: string, params: unknown[] = []) => (await one<{ n: number }>(sql, params)).n;
const plan = (code: string) => one<{ id: string; owner_review_id: string | null; owner_completed_at: string | null; join_outcome: string; unlocked_at: string | null }>(
  "SELECT pc.* FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE pc.property_id=$1 AND c.code=$2", [HOME, code]);
const definition = async (signature: string) => (await one<{ d: string }>(`SELECT pg_get_functiondef('${signature}'::regprocedure) d`)).d.trim();

describe("Active Owner meeting package on isolated PostgreSQL", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(read(`${DIR}/practice.sql`));
    for (const name of ["private.ao_unlock", "private.ao_add_plan_card", "private.ao_plan_outcomes", "public.ao_card_save", "public.ao_submit_card", "public.ao_submit_card_with_files", "public.ao_edit_card_answer", "public.save_owner_card_work", "public.ao_owner_portal_plan", "public.ao_process_clocks"]) {
      await db.exec(capture(name));
    }
    clocksBefore = await definition("public.ao_process_clocks(timestamp with time zone)");
    await db.exec(read(`${DIR}/preflight.sql`));
    await db.exec(read(`${DIR}/up.sql`));
    await db.exec(read(`${DIR}/audit.sql`));
  });
  afterAll(async () => db?.close());

  it("adds exactly six optional, unlocked meeting cards and preserves the unrelated library", async () => {
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE code=ANY($1) AND status='released'", [CODES])).toBe(6);
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE meeting_type IS NOT NULL AND lock_rule<>'none'")).toBe(0);
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE meeting_type IS NOT NULL AND stage_window<>'anytime'")).toBe(0);
    expect(await count("SELECT count(*)::int n FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code=ANY($1) AND pc.join_outcome='open' AND pc.unlocked_at IS NOT NULL", [CODES])).toBe(6);
    expect(await count("SELECT count(*)::int n FROM public.ao_home_plan_cards WHERE card_id=(SELECT id FROM public.ao_library_cards WHERE code='O01')")).toBe(0);
    expect(await count("SELECT count(*)::int n FROM public.ao_home_plan_settings_history")).toBe(0);
    expect(await count("SELECT count(*)::int n FROM public.owner_notifications n JOIN public.ao_home_plan_cards pc ON pc.owner_review_id=n.review_id JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code=ANY($1)", [CODES])).toBe(0);
  });

  it("retires and hides only the two unfinished predecessors without deleting their records", async () => {
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE code IN ('A31','A33') AND status='retired' AND retired_at IS NOT NULL")).toBe(2);
    expect(await count("SELECT count(*)::int n FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A31','A33') AND pc.join_outcome='already_covered' AND pc.covered_reason='replaced_by_active_owner_meeting_cards'")).toBe(2);
    expect(await count("SELECT count(*)::int n FROM public.owner_reviews WHERE id='30000000-0000-4000-8000-000000000001' AND archived_at IS NOT NULL")).toBe(1);
    expect(await count("SELECT count(*)::int n FROM public.ao_library_card_history h JOIN public.ao_library_cards c ON c.id=h.card_id WHERE c.code IN ('A31','A33')")).toBe(2);
  });

  it("opens all six for a future home at either onboarding or operations stage", async () => {
    for (const stage of ["onboarding_early", "operations"]) {
      await db.query("SELECT set_config('test.stage',$1,false)", [stage]);
      const rows = await db.query<{ code: string; outcome: string }>("SELECT code,outcome FROM private.ao_plan_outcomes($1) WHERE code=ANY($2) ORDER BY code", [FUTURE_HOME, CODES]);
      expect(rows.rows).toEqual(CODES.map((code) => ({ code, outcome: "open" })));
    }
  });

  it("returns the meeting rules to the owner through the existing guarded portal reader", async () => {
    await as(OWNER);
    const rows = await db.query<{ code: string; meeting_type: string; repeat_rule: string }>("SELECT code,meeting_type,repeat_rule FROM public.ao_owner_portal_plan($1) WHERE code=ANY($2) ORDER BY code", [PROGRAM, CODES]);
    expect(rows.rows).toHaveLength(6);
    expect(rows.rows.find((row) => row.code === "A64")).toEqual({ code: "A64", meeting_type: "weekly", repeat_rule: "weekly_manual_close" });
    expect(await count("SELECT count(*)::int n FROM public.ao_owner_portal_plan($1) WHERE code IN ('A31','A33')", [PROGRAM])).toBe(0);
  });

  it("keeps Weekly check-ins open for repeat time and notes, with an editable first answer", async () => {
    const weekly = await plan("A64");
    const firstKey = crypto.randomUUID();
    const first = { saveKey: firstKey, programId: PROGRAM, source: "plan", cardId: weekly.id, propertyIds: [HOME], activity: "First weekly meeting notes", minutes: 30, entryDate: "2026-12-08", values: { note: "First" }, files: [], paths: [], phase: "onboarding", mode: "save" };
    await as(OWNER);
    await expect(db.query("SELECT public.ao_close_meeting_series($1)", [weekly.id])).rejects.toThrow(/Log a check-in/);
    await db.query("SELECT public.save_owner_card_work($1)", [JSON.stringify(first)]);
    expect((await plan("A64")).owner_completed_at).toBeNull();
    expect((await one<{ status: string }>("SELECT status FROM public.owner_reviews WHERE id=$1", [weekly.owner_review_id])).status).toBe("awaiting_owner");
    expect(await count("SELECT count(*)::int n FROM public.ao_contributions WHERE plan_card_id=$1", [weekly.id])).toBe(1);
    expect(await count("SELECT count(*)::int n FROM public.owner_time_entries WHERE review_id=$1", [weekly.owner_review_id])).toBe(1);

    const second = { ...first, saveKey: crypto.randomUUID(), activity: "Second weekly meeting notes", values: { note: "Second" }, mode: "add" };
    await db.query("SELECT public.save_owner_card_work($1)", [JSON.stringify(second)]);
    expect(await count("SELECT count(*)::int n FROM public.ao_contributions WHERE plan_card_id=$1", [weekly.id])).toBe(1);
    expect(await count("SELECT count(*)::int n FROM public.owner_time_entries WHERE review_id=$1", [weekly.owner_review_id])).toBe(2);
    expect((await plan("A64")).owner_completed_at).toBeNull();

    const edit = { ...first, saveKey: crypto.randomUUID(), editSaveId: firstKey, values: { note: "First, corrected" } };
    await db.query("SELECT public.save_owner_card_work($1)", [JSON.stringify(edit)]);
    expect(await count("SELECT count(*)::int n FROM public.ao_contributions WHERE plan_card_id=$1", [weekly.id])).toBe(1);
    expect(await count("SELECT count(*)::int n FROM public.ao_contribution_changes WHERE plan_card_id=$1", [weekly.id])).toBe(1);
    expect((await one<{ v: string }>("SELECT field_values->>'note' v FROM public.ao_contributions WHERE plan_card_id=$1", [weekly.id])).v).toBe("First, corrected");

    const last = { ...first, saveKey: crypto.randomUUID(), activity: "Final weekly meeting notes", minutes: 15, values: { note: "Last" }, mode: "add", closeSeries: true };
    await db.query("SELECT public.save_owner_card_work($1)", [JSON.stringify(last)]);
    expect((await plan("A64")).owner_completed_at).not.toBeNull();
    expect((await one<{ status: string }>("SELECT status FROM public.owner_reviews WHERE id=$1", [weekly.owner_review_id])).status).toBe("answered");
    expect(await count("SELECT count(*)::int n FROM public.owner_time_entries WHERE review_id=$1", [weekly.owner_review_id])).toBe(3);
    expect(await count("SELECT count(*)::int n FROM public.ao_contributions WHERE plan_card_id=$1", [weekly.id])).toBe(1);
    expect(await count("SELECT count(*)::int n FROM public.audit_log WHERE action='ao_weekly_series_closed' AND entity_id=$1 AND actor_id=$2", [weekly.id, OWNER])).toBe(1);
    expect((await db.query("SELECT public.ao_close_meeting_series($1)", [weekly.id])).rows[0]).toEqual({ ao_close_meeting_series: false });
  });

  it("lets authorized staff close another weekly series and refuses an unrelated owner", async () => {
    await as(ADMIN);
    await db.exec("SELECT set_config('resolve.owner_release_batch','on',false)");
    const other = await one<{ id: string }>("SELECT private.ao_add_plan_card($1,$3,(SELECT id FROM public.ao_library_cards WHERE code='A64'),'open',NULL,NULL,$2) id", [FUTURE_HOME, ADMIN, PROGRAM]);
    await db.exec("SELECT set_config('resolve.owner_release_batch','off',false)");
    await as(OTHER_OWNER);
    await expect(db.query("SELECT public.ao_close_meeting_series($1)", [other.id])).rejects.toThrow(/Not allowed/);
    await as(ADMIN);
    expect((await db.query("SELECT public.ao_close_meeting_series($1)", [other.id])).rows[0]).toEqual({ ao_close_meeting_series: true });
    expect(await count("SELECT count(*)::int n FROM public.audit_log WHERE action='ao_weekly_series_closed' AND entity_id=$1 AND actor_id=$2", [other.id, ADMIN])).toBe(1);
  });

  it("keeps ordinary one-time card completion unchanged", async () => {
    await as(ADMIN);
    const ordinary = await one<{ id: string }>("SELECT private.ao_add_plan_card($1,$2,(SELECT id FROM public.ao_library_cards WHERE code='O01'),'open',NULL,NULL,$3) id", [HOME, PROGRAM, ADMIN]);
    await as(OWNER);
    await db.query("SELECT public.ao_submit_card($1,'{\"answer\":\"Done\"}')", [ordinary.id]);
    expect((await plan("O01")).owner_completed_at).not.toBeNull();
    await expect(db.query("SELECT public.ao_submit_card($1,'{}')", [ordinary.id])).rejects.toThrow(/already answered/);
  });

  it("preserves owner boundaries and library-edit permissions", async () => {
    const weekly = await plan("A64");
    await as(OTHER_OWNER);
    await expect(db.query("SELECT public.ao_submit_card($1,'{}')", [weekly.id])).rejects.toThrow(/Not allowed/);
    await as(OWNER);
    await expect(db.query("SELECT public.ao_card_save((SELECT id FROM public.ao_library_cards WHERE code='O01'),'{}')")).rejects.toThrow(/Only Admin/);
    await as(ADMIN);
    await expect(db.query("SELECT public.ao_card_save((SELECT id FROM public.ao_library_cards WHERE code='O01'),'{\"meeting_type\":\"intro\",\"repeat_rule\":\"weekly_manual_close\"}')")).rejects.toThrow(/ao_library_cards_repeat_rule_check/);
    await db.query("SELECT public.ao_card_save((SELECT id FROM public.ao_library_cards WHERE code='O01'),'{\"meeting_type\":\"intro\",\"repeat_rule\":\"once\"}')");
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE code='O01' AND meeting_type='intro' AND version=2")).toBe(1);
    expect((await one<{ ok: boolean }>("SELECT has_function_privilege('authenticated','public.ao_owner_portal_plan(uuid)','EXECUTE') ok")).ok).toBe(true);
    expect((await one<{ ok: boolean }>("SELECT has_function_privilege('anon','public.ao_owner_portal_plan(uuid)','EXECUTE') ok")).ok).toBe(false);
  });

  it("does not add an automatic weekly end date", async () => {
    expect(await definition("public.ao_process_clocks(timestamp with time zone)")).toBe(clocksBefore);
  });

  it("refuses destructive undo after homeowner activity, then restores the original package exactly when unused", async () => {
    await as(null);
    await expect(db.exec(read(`${DIR}/undo.sql`))).rejects.toThrow(/has activity/);
    await db.exec("ROLLBACK");
    await db.exec(`DELETE FROM public.owner_work_saves WHERE card_id IN (SELECT pc.id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A60','A61','A62','A63','A64','A65'));
      DELETE FROM public.owner_time_entries WHERE review_id IN (SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A60','A61','A62','A63','A64','A65'));
      DELETE FROM public.ao_contribution_changes WHERE plan_card_id IN (SELECT pc.id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A60','A61','A62','A63','A64','A65'));
      DELETE FROM public.ao_contributions WHERE plan_card_id IN (SELECT pc.id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A60','A61','A62','A63','A64','A65'));
      UPDATE public.ao_home_plan_cards SET owner_completed_at=NULL WHERE property_id='${HOME}';
      UPDATE public.owner_reviews r SET status='awaiting_owner',responded_at=NULL FROM public.ao_home_plan_cards pc WHERE r.id=pc.owner_review_id AND pc.property_id='${HOME}';
      DELETE FROM public.audit_log WHERE action='ao_weekly_series_closed';
      DELETE FROM public.owner_notifications WHERE review_id IN (SELECT owner_review_id FROM public.ao_home_plan_cards WHERE property_id='${FUTURE_HOME}');
      WITH removed AS (DELETE FROM public.ao_home_plan_cards WHERE property_id='${FUTURE_HOME}' RETURNING owner_review_id) DELETE FROM public.owner_reviews r USING removed WHERE r.id=removed.owner_review_id;`);
    await db.exec(read(`${DIR}/undo.sql`));
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE code=ANY($1)", [CODES])).toBe(0);
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE code='A31' AND status='released' AND version=4 AND retired_at IS NULL")).toBe(1);
    expect(await count("SELECT count(*)::int n FROM public.ao_library_cards WHERE code='A33' AND status='released' AND version=3 AND retired_at IS NULL")).toBe(1);
    expect((await plan("A31")).join_outcome).toBe("skipped_passed");
    expect((await plan("A33")).join_outcome).toBe("locked");
    expect(await count("SELECT count(*)::int n FROM public.owner_reviews WHERE id='30000000-0000-4000-8000-000000000001' AND archived_at IS NULL")).toBe(1);
    for (const [name, signature] of [["public.ao_card_save", "public.ao_card_save(uuid,jsonb)"], ["public.ao_submit_card", "public.ao_submit_card(uuid,jsonb)"], ["public.ao_edit_card_answer", "public.ao_edit_card_answer(uuid,jsonb,jsonb)"], ["public.save_owner_card_work", "public.save_owner_card_work(jsonb)"], ["public.ao_owner_portal_plan", "public.ao_owner_portal_plan(uuid)"]] as const) {
      expect(await definition(signature)).toBe(capture(name));
    }
    expect(await definition("public.ao_process_clocks(timestamp with time zone)")).toBe(clocksBefore);
    expect(await count("SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='public' AND table_name='ao_library_cards' AND column_name IN ('meeting_type','repeat_rule')")).toBe(0);
    expect(await count("SELECT count(*)::int n FROM public.audit_log WHERE action='active_owner_meeting_cards_applied'")).toBe(0);
  });
});
