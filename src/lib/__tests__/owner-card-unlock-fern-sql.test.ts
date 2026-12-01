// @ts-nocheck: isolated SQL fixture, row shapes are checked by assertions.
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1);
const PM = U(2);
const OWNER = U(3);
const OWNER_RECORD = U(4);
const OTHER_OWNER_RECORD = U(5);
const OTHER_HOME = U(10);
const OTHER_PROGRAM = U(20);
const OTHER_TASK = U(30);
const OTHER_REVIEW = U(31);
const OTHER_PLAN = U(32);
const OTHER_CARD = U(33);
const NEW_TASK = U(40);
const FERN = "e0fc2763-1186-4b5a-9866-2bd9ff86f55d";
const FERN_PROGRAM = "c4f09fc4-7c10-4f35-964d-ed183d7691d7";
const FERN_TASK = "ded2d937-5ec5-4fc1-899a-40986fce57aa";
const ORIGINAL = "968f191d-e8a9-4402-aa59-1896e7f891ca";
const DUPLICATE = "01be095a-f595-4ce6-a718-4bb01ff40c13";
const PLAN = "93949ada-2aea-4322-9c86-2555d3e2a0a8";
const CATALOG = "ff23c99c-0291-4b24-b592-15a907353b43";
const SENDER = "40de2f41-5596-4ec1-98d7-29e16549a25f";
const DOC_1 = "2301e3f5-b32f-4a55-8194-d5ad08c58892";
const DOC_2 = "04dbf44f-0c6a-4306-bd0f-f4762a372236";
const NOTE = `Invoicing Timeline
Please review the furniture package cost and make ready estimate below. Invoices will be sent in three parts:

Invoice 1 (day of or day after closing): 50% of the furniture package and 50% of the make ready estimate.

Invoice 2 (about 14 days later, once all furniture has arrived): The remaining 50% of the furniture package.

Invoice 3 (about 3 to 4 weeks after closing): The final make ready balance once all costs are in. Any difference from the estimate, up or down, will be reflected here.`;
const WHY = "Invoices that need a homeowner decision must be resolved for furnishing to continue on schedule.";

let db: PGlite;
const as = async (uid: string | null) => db.query("SELECT set_config('test.uid', $1, false)", [uid ?? ""]);
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const count = async (sql: string, params: unknown[] = []) => (await one<{ n: number }>(sql, params)).n;

const STUBS = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated;
CREATE TYPE public.app_role AS ENUM ('admin','manager','tech','vendor','owner','onboarding');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('test.uid', true),''), nullif(current_setting('request.jwt.claim.sub', true),''))::uuid $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
CREATE TABLE public.staff(id uuid PRIMARY KEY, is_admin boolean NOT NULL DEFAULT false, onb_director boolean NOT NULL DEFAULT false);
CREATE FUNCTION public.is_internal_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1) $$;
CREATE FUNCTION public.is_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1) $$;
CREATE FUNCTION private.is_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1) $$;
CREATE FUNCTION public.is_onboarding_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1) $$;
CREATE FUNCTION private.is_onboarding_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1) $$;
CREATE FUNCTION private.is_onboarding_leader(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1 AND (onb_director OR is_admin)) $$;
CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1 AND is_admin AND $2='admin') $$;
CREATE FUNCTION public.is_onboarding_director(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1 AND onb_director) $$;
CREATE FUNCTION public.is_director(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.seat_holder(text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION private.actor_label(uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'Admin'::text $$;
CREATE FUNCTION private.is_synthetic_account() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.active_owner_may_act(boolean) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION private.onboarding_work_locked(uuid[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.change_owner_program(uuid,uuid,text,uuid,date,jsonb,text,text,text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN END $$;
`;
const AFTER_SCHEMA = `
CREATE TABLE private.members(program_id uuid, user_id uuid, removed_at timestamptz);
GRANT SELECT ON public.staff, private.members TO authenticated;
CREATE FUNCTION private.is_program_member(uuid, uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM private.members WHERE program_id=$1 AND user_id=$2 AND removed_at IS NULL) $$;
CREATE FUNCTION private.owner_program_readable(uuid, uuid, boolean) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT private.is_program_member($2, $1) $$;
CREATE FUNCTION public.format_property_label(jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('primary', $1->>'name') $$;
CREATE TABLE public.tickets(id uuid PRIMARY KEY, property_id uuid, is_demo boolean DEFAULT false);
CREATE TABLE public.onboarding_templates(id uuid PRIMARY KEY, key text, name text);
CREATE TABLE public.onboarding_template_versions(id uuid PRIMARY KEY, template_id uuid, version int, snapshot jsonb);
CREATE TABLE public.onboarding_task_file_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, receiving_task_id uuid, source_task_id uuid, origin text, created_by uuid, UNIQUE(receiving_task_id, source_task_id));
CREATE FUNCTION public.plan_step_applies(jsonb, text, text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.project_role_assignee(uuid, text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${PM}'::uuid $$;
CREATE FUNCTION public.plan_due_from_rule(date, int, text) RETURNS date LANGUAGE sql STABLE AS $$ SELECT $1 + coalesce($2,0) $$;
ALTER TABLE public.ao_library_cards ADD COLUMN owner_needed boolean NOT NULL DEFAULT true;
CREATE TABLE public.documents(id uuid PRIMARY KEY, title text, original_filename text, entity_type text, entity_id uuid,
  visibility text, upload_status text, archived_at timestamptz);
CREATE TABLE public.owner_time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), review_id uuid);
`;
const LIVE = ["ao_central", "ao_add_business_days", "ao_home_stage", "ao_is_editor", "ao_title_key", "ao_card_coverage",
  "ao_live_card_match", "ao_task_completed", "ao_guard_owner_item", "ao_process_clocks", "notify_owner_of_review",
  "owner_business_decision_guard", "owner_current_property_for_actor", "append_owner_review_message",
  "manage_owner_review_conversation", "block_owner_message_mutation", "block_demo_owner_notification_delivery"];
const live = (name: string) => read(`docs/pending/active-owner-fix/live-capture/${name}.sql`);
const CURRENT_UNLOCK = read("docs/pending/ao-guard-engine-fix/apply.sql")
  .match(/CREATE OR REPLACE FUNCTION private\.ao_unlock[\s\S]*?END \$function\$;/)?.[0] ?? "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(read("src/lib/__tests__/fixtures/active-owner-fix-schema.sql"));
  await db.exec(AFTER_SCHEMA);
  for (const name of LIVE) await db.exec(live(name));
  await db.exec(CURRENT_UNLOCK);
  await db.exec(read("docs/pending/ao-owner-needed/live-capture/deps/guard_owner_lifecycle_writes.sql"));
  await db.exec(read("docs/pending/active-owner-fix/02_engine.sql"));
  // Captured current send function, matching the live hash checked by preflight.
  await db.exec(read("docs/pending/owner-send-title/99-undo.sql"));
  await db.exec(CURRENT_UNLOCK);
  await db.exec(read("docs/pending/ao-owner-needed/live-capture/deps/guard_owner_lifecycle_writes.sql"));

  await db.exec(`
    INSERT INTO public.staff VALUES ('${ADMIN}', true, false), ('${PM}', false, false), ('${SENDER}', false, false);
    INSERT INTO public.profiles(id, full_name) VALUES ('${OWNER}', 'Pat Owner'), ('${SENDER}', 'Project Manager');
    INSERT INTO public.property_owners(id, active, source_owner_id) VALUES
      ('${OWNER_RECORD}', true, 'owner-1'), ('${OTHER_OWNER_RECORD}', true, 'owner-2');
    INSERT INTO public.properties(id, name, owner_record_id) VALUES
      ('${FERN}', '3400 N Fern Ave W', '${OWNER_RECORD}'), ('${OTHER_HOME}', '1 Test St', '${OTHER_OWNER_RECORD}');
    INSERT INTO public.owner_programs(id, property_id, owner_user_id, status, owner_record_id, notify_email) VALUES
      ('${FERN_PROGRAM}', '${FERN}', '${OWNER}', 'active', '${OWNER_RECORD}', false),
      ('${OTHER_PROGRAM}', '${OTHER_HOME}', '${OWNER}', 'active', '${OTHER_OWNER_RECORD}', false);
    INSERT INTO private.members VALUES ('${FERN_PROGRAM}', '${OWNER}', null), ('${OTHER_PROGRAM}', '${OWNER}', null);
    INSERT INTO public.owner_program_properties(program_id, property_id) VALUES
      ('${FERN_PROGRAM}', '${FERN}'), ('${OTHER_PROGRAM}', '${OTHER_HOME}');
    INSERT INTO public.onboarding_projects(property_id, project_manager) VALUES
      ('${FERN}', '${PM}'), ('${OTHER_HOME}', '${PM}');
    INSERT INTO public.onboarding_tasks(id, property_id, title, status, assigned_to, completed_at, completed_by) VALUES
      ('${FERN_TASK}', '${FERN}', 'Share the first onboarding invoice with the Active Owner', 'complete', '${PM}', '2026-11-18 00:11:53.480384+00', '${SENDER}'),
      ('${OTHER_TASK}', '${OTHER_HOME}', 'Internal invoice wording', 'open', '${PM}', null, null),
      ('${NEW_TASK}', '${OTHER_HOME}', 'Send a new homeowner task', 'open', '${PM}', null, null);
    INSERT INTO public.ao_library_cards(id, code, title, what_text, why_text, lane, stage_window, status, owner_needed, deadline_business_days)
    VALUES
      ('${CATALOG}', 'A28', 'Respond to furnishing invoices', 'Catalog steps', '${WHY}', 'critical', 'onboarding_early', 'released', true, 3),
      ('${OTHER_CARD}', 'T01', 'Respond to furnishing invoices', 'Other steps', 'Catalog instructions', 'critical', 'onboarding_early', 'released', true, 3);
    INSERT INTO public.owner_reviews(id, program_id, property_id, phase, stage, title, recommendation, status, source_type,
      owner_action_type, onboarding_task_id, respond_by, available_from, is_demo, created_by, task_type, closed_at, outcome, created_at)
    VALUES
      ('${ORIGINAL}', '${FERN_PROGRAM}', '${FERN}', 'onboarding', 'onboarding_early', 'Respond to furnishing invoices', '${WHY}',
        'closed', 'onboarding', 'participate', '${FERN_TASK}', '2026-11-20', '2026-11-18 00:11:53.480384+00', false, '${SENDER}',
        'property_specific', '2026-11-23 15:00:12.59385+00', 'Owner opportunity expired, ARHA completed', '2026-11-13 00:13:31.375303+00'),
      ('${DUPLICATE}', '${FERN_PROGRAM}', '${FERN}', 'onboarding', 'onboarding', 'Share the first onboarding invoice with the Active Owner', $note$${NOTE}$note$,
        'awaiting_owner', 'onboarding', 'review_comment', null, null, '2026-11-18 00:11:53.480384+00', false, '${SENDER}',
        'property_specific', null, null, '2026-11-18 00:11:53.480384+00'),
      ('${OTHER_REVIEW}', '${OTHER_PROGRAM}', '${OTHER_HOME}', 'onboarding', 'onboarding_early', 'Respond to furnishing invoices',
        'Coming soon: waiting on ARHA', 'prepared', 'onboarding', 'participate', '${OTHER_TASK}', null, null, false, '${SENDER}',
        'property_specific', null, null, '2026-11-13 00:13:31.375303+00');
    INSERT INTO public.ao_home_plan_cards(id, property_id, program_id, card_id, card_version, join_outcome, owner_review_id,
      linked_task_id, unlocked_at, unlocked_by, deadline_at, reminder_at, cutoff_at, reminder_sent_at, expired_at)
    VALUES
      ('${PLAN}', '${FERN}', '${FERN_PROGRAM}', '${CATALOG}', 1, 'locked', '${ORIGINAL}', '${FERN_TASK}',
        '2026-11-18 00:11:53.480384+00', '${SENDER}', '2026-11-20 23:00:00+00', '2026-11-19 23:00:00+00',
        '2026-11-23 15:00:00+00', '2026-11-19 23:00:08.597267+00', '2026-11-23 15:00:12.59385+00'),
      ('${OTHER_PLAN}', '${OTHER_HOME}', '${OTHER_PROGRAM}', '${OTHER_CARD}', 1, 'locked', '${OTHER_REVIEW}', '${OTHER_TASK}',
        null, null, null, null, null, null, null);
    INSERT INTO public.owner_item_task_sends(review_id, task_id, property_id, program_id, sent_by, sent_at, note, is_demo)
    VALUES ('${DUPLICATE}', '${FERN_TASK}', '${FERN}', '${FERN_PROGRAM}', '${SENDER}', '2026-11-18 00:11:53.480384+00', $note$${NOTE}$note$, false);
    INSERT INTO public.documents(id, title, original_filename, entity_type, entity_id, visibility, upload_status) VALUES
      ('${DOC_1}', 'Make Ready Estimate.pdf', 'Make Ready Estimate.pdf', 'onboarding_task', '${FERN_TASK}', 'owner_shared', 'stored'),
      ('${DOC_2}', 'Furnishing Invoice Breakdown.pdf', 'Furnishing Invoice Breakdown.pdf', 'onboarding_task', '${FERN_TASK}', 'owner_shared', 'stored');
  `);
  await db.exec(`
    CREATE TRIGGER ao_guard_owner_item BEFORE INSERT ON public.owner_reviews FOR EACH ROW EXECUTE FUNCTION private.ao_guard_owner_item();
    CREATE TRIGGER owner_opportunity_write_boundary BEFORE INSERT OR DELETE OR UPDATE ON public.owner_reviews FOR EACH ROW EXECUTE FUNCTION private.guard_owner_lifecycle_writes();
    CREATE TRIGGER owner_reviews_notify_owner AFTER INSERT OR UPDATE ON public.owner_reviews FOR EACH ROW WHEN ((NOT new.auto_ticket)) EXECUTE FUNCTION notify_owner_of_review();
    CREATE TRIGGER ao_unlock_on_task_complete AFTER UPDATE OF status ON public.onboarding_tasks FOR EACH ROW EXECUTE FUNCTION private.ao_task_completed();
  `);
  const capturedHashes = await one<{ send: string; guard: string }>(`SELECT
    (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.send_task_to_owner_item(uuid,text,date)'::regprocedure) AS send,
    (SELECT md5(prosrc) FROM pg_proc WHERE oid='private.guard_owner_lifecycle_writes()'::regprocedure) AS guard`);
  const fixturePreflight = read("docs/pending/owner-card-unlock-fern/00-preflight.sql")
    .replace("687018240bf27a987fcdcbe5c7279b41", capturedHashes.send)
    .replace("0af5ea64148c0d240f3699c71009c25f", capturedHashes.guard);
  await db.exec(fixturePreflight);
  await db.exec(read("docs/pending/owner-card-unlock-fern/01-apply.sql"));
});

afterAll(async () => db?.close());

describe("owner-card-unlock-fern isolated practice", () => {
  it("archives only the duplicate and reopens the catalog card with the note and both PDFs", async () => {
    const original = await one<{ title: string; status: string; closed_at: string | null; outcome: string | null; recommendation: string; staff_context: string }>(
      "SELECT * FROM public.owner_reviews WHERE id=$1", [ORIGINAL]);
    expect(original.title).toBe("Respond to furnishing invoices");
    expect(original.status).toBe("awaiting_owner");
    expect(original.closed_at).toBeNull();
    expect(original.outcome).toBeNull();
    expect(original.recommendation).toBe(`${WHY}\n\n${NOTE}`);
    expect(original.staff_context).toBe(NOTE);
    const duplicate = await one<{ status: string; archived_at: string | null }>("SELECT * FROM public.owner_reviews WHERE id=$1", [DUPLICATE]);
    expect(duplicate.status).toBe("closed");
    expect(duplicate.archived_at).not.toBeNull();
    const send = await one<{ review_id: string; note: string; sent_at: string }>("SELECT * FROM public.owner_item_task_sends WHERE task_id=$1", [FERN_TASK]);
    expect(send.review_id).toBe(ORIGINAL);
    expect(send.note).toBe(NOTE);
    expect(new Date(send.sent_at).toISOString()).toBe("2026-11-18T00:11:53.480Z");
    const plan = await one<{ expired_at: string | null; unlocked_at: string | null; deadline_at: string | null }>(
      "SELECT * FROM public.ao_home_plan_cards WHERE id=$1", [PLAN]);
    expect(plan.expired_at).toBeNull();
    expect(plan.unlocked_at).not.toBeNull();
    expect(plan.deadline_at).not.toBeNull();
    expect(await count("SELECT count(*)::int n FROM public.documents WHERE entity_id=$1 AND visibility='owner_shared' AND archived_at IS NULL", [FERN_TASK])).toBe(2);
    expect(await count("SELECT count(*)::int n FROM public.owner_notifications WHERE review_id IN ($1,$2)", [ORIGINAL, DUPLICATE])).toBe(0);
    expect(await count("SELECT count(*)::int n FROM public.audit_log WHERE action='owner_card_cleanup_fern'")).toBe(1);
  });

  it("unlocks and reuses a linked prepared card without changing its title or adding a card", async () => {
    await as(PM);
    const before = await count("SELECT count(*)::int n FROM public.owner_reviews");
    const result = (await one<{ r: { sent: boolean; review_id: string; card_reused: boolean } }>(
      "SELECT public.send_task_to_owner_item($1, 'Please review both attached invoice PDFs.', '2099-12-10'::date) r", [OTHER_TASK])).r;
    expect(result).toMatchObject({ sent: true, review_id: OTHER_REVIEW, card_reused: true });
    expect(await count("SELECT count(*)::int n FROM public.owner_reviews")).toBe(before);
    expect(await count("SELECT count(*)::int n FROM public.owner_reviews WHERE onboarding_task_id=$1", [OTHER_TASK])).toBe(1);
    const review = await one<{ title: string; recommendation: string; status: string; respond_by: string }>(
      "SELECT * FROM public.owner_reviews WHERE id=$1", [OTHER_REVIEW]);
    expect(review.title).toBe("Respond to furnishing invoices");
    expect(review.recommendation).toBe("Catalog instructions\n\nPlease review both attached invoice PDFs.");
    expect(review.status).toBe("awaiting_owner");
    expect(new Date(review.respond_by).toISOString()).toBe("2099-12-10T00:00:00.000Z");
    const plan = await one<{ unlocked_at: string | null; expired_at: string | null }>(
      "SELECT * FROM public.ao_home_plan_cards WHERE id=$1", [OTHER_PLAN]);
    expect(plan.unlocked_at).not.toBeNull();
    expect(plan.expired_at).toBeNull();
    expect(await count("SELECT count(*)::int n FROM public.owner_item_task_sends WHERE task_id=$1 AND review_id=$2", [OTHER_TASK, OTHER_REVIEW])).toBe(1);
    expect((await one<{ status: string }>("SELECT status FROM public.onboarding_tasks WHERE id=$1", [OTHER_TASK])).status).toBe("complete");
  });

  it("creates one card only when the Task has no linked card", async () => {
    await as(PM);
    const result = (await one<{ r: { review_id: string; card_reused: boolean } }>(
      "SELECT public.send_task_to_owner_item($1, 'Please review the new homeowner request.') r", [NEW_TASK])).r;
    expect(result.card_reused).toBe(false);
    const review = await one<{ title: string; recommendation: string; onboarding_task_id: string }>(
      "SELECT * FROM public.owner_reviews WHERE id=$1", [result.review_id]);
    expect(review).toMatchObject({ title: "Send a new homeowner task", recommendation: "Please review the new homeowner request.", onboarding_task_id: NEW_TASK });
    expect(await count("SELECT count(*)::int n FROM public.owner_reviews WHERE onboarding_task_id=$1", [NEW_TASK])).toBe(1);
  });

  it("undo restores the captured Fern records and keeps an audit line", async () => {
    await db.exec(read("docs/pending/owner-card-unlock-fern/99-undo.sql"));
    const original = await one<{ status: string; recommendation: string; outcome: string }>("SELECT * FROM public.owner_reviews WHERE id=$1", [ORIGINAL]);
    expect(original).toMatchObject({ status: "closed", recommendation: WHY, outcome: "Owner opportunity expired, ARHA completed" });
    const duplicate = await one<{ status: string; archived_at: string | null }>("SELECT * FROM public.owner_reviews WHERE id=$1", [DUPLICATE]);
    expect(duplicate.status).toBe("awaiting_owner");
    expect(duplicate.archived_at).toBeNull();
    expect((await one<{ review_id: string }>("SELECT * FROM public.owner_item_task_sends WHERE task_id=$1", [FERN_TASK])).review_id).toBe(DUPLICATE);
    expect((await one<{ expired_at: string | null }>("SELECT expired_at FROM public.ao_home_plan_cards WHERE id=$1", [PLAN])).expired_at).not.toBeNull();
    expect(await count("SELECT count(*)::int n FROM public.audit_log WHERE action='owner_card_cleanup_fern_undo'")).toBe(1);
  });
});
