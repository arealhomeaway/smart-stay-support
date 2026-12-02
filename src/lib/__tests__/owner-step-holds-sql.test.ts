// @ts-nocheck: isolated SQL fixture, row shapes are checked by assertions.
import { beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(`docs/pending/owner-step-holds/${p}`, "utf8");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PM = U(1), TPL = U(2), OTHER_TPL = U(3), HOME = U(10);
const S_MOOD = U(20), S_BUY = U(21), S_DECOR = U(22), S_PLAIN = U(23), S_OTHER = U(24);
const T_MOOD = U(30), T_BUY = U(31), T_DECOR = U(32), T_PLAIN = U(33);
let db: PGlite;
const as = (uid: string | null) => db.exec(`SELECT set_config('test.uid','${uid ?? ""}',false)`);

const FIXTURE = `
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE FUNCTION private.is_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='${PM}'::uuid $$;
CREATE FUNCTION public.is_onboarding_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='${PM}'::uuid $$;
CREATE FUNCTION private.onboarding_scope_ok(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE TABLE public.onboarding_template_tasks(id uuid PRIMARY KEY, template_id uuid, title text, owner_dependency text, requires_owner_approval boolean DEFAULT false, opportunity jsonb);
CREATE TABLE public.onboarding_tasks(id uuid PRIMARY KEY, property_id uuid, template_task_id uuid, title text, status text DEFAULT 'open', owner_approval_status text, archived_at timestamptz, exception_reason text, exception_by uuid, exception_at timestamptz);
CREATE TABLE public.work_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_task_id uuid, kind text, status text);
CREATE TABLE public.audit_log(id bigint GENERATED ALWAYS AS IDENTITY, actor_id uuid, action text, entity_type text, entity_id uuid, entity_label text, reason text, before_value jsonb, after_value jsonb);
INSERT INTO public.onboarding_template_tasks(id,template_id,title,owner_dependency,requires_owner_approval) VALUES
 ('${S_MOOD}','${TPL}','Mood board approval','business_decision',true),
 ('${S_BUY}','${TPL}','Purchase essentials',NULL,false),
 ('${S_DECOR}','${TPL}','Purchase furnishings and decor',NULL,false),
 ('${S_PLAIN}','${TPL}','Plain step',NULL,false),
 ('${S_OTHER}','${OTHER_TPL}','Other plan step',NULL,false);
INSERT INTO public.onboarding_tasks(id,property_id,template_task_id,title) VALUES
 ('${T_MOOD}','${HOME}','${S_MOOD}','Mood board approval'),
 ('${T_BUY}','${HOME}','${S_BUY}','Purchase essentials'),
 ('${T_DECOR}','${HOME}','${S_DECOR}','Purchase furnishings and decor'),
 ('${T_PLAIN}','${HOME}','${S_PLAIN}','Plain step');
`;

describe("owner step holds isolated apply and undo", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(FIXTURE);
    await db.exec(read("00-preflight.sql"));
    await db.exec(read("01-apply.sql"));
  });

  it("changes nothing by default", async () => {
    await db.exec(`UPDATE onboarding_tasks SET status='complete' WHERE id='${T_PLAIN}'`);
    await as(PM);
    expect((await db.query(`SELECT * FROM onboarding_owner_holds('${HOME}')`)).rows).toHaveLength(0);
  });

  it("refuses holds on a non-touchpoint, itself, or another plan", async () => {
    await expect(db.exec(`UPDATE onboarding_template_tasks SET holds_step_ids=ARRAY['${S_BUY}']::uuid[] WHERE id='${S_PLAIN}'`)).rejects.toThrow("owner touchpoint");
    await expect(db.exec(`UPDATE onboarding_template_tasks SET holds_step_ids=ARRAY['${S_MOOD}']::uuid[] WHERE id='${S_MOOD}'`)).rejects.toThrow("itself");
    await expect(db.exec(`UPDATE onboarding_template_tasks SET holds_step_ids=ARRAY['${S_OTHER}']::uuid[] WHERE id='${S_MOOD}'`)).rejects.toThrow("same plan");
  });

  it("shows Waiting on owner and refuses completion until an exception or the owner finishes", async () => {
    await db.exec(`UPDATE onboarding_template_tasks SET holds_step_ids=ARRAY['${S_BUY}','${S_DECOR}']::uuid[] WHERE id='${S_MOOD}'`);
    const held = (await db.query(`SELECT task_id, touchpoint_title FROM onboarding_owner_holds('${HOME}') ORDER BY task_id`)).rows;
    expect(held).toEqual([
      { task_id: T_BUY, touchpoint_title: "Mood board approval" },
      { task_id: T_DECOR, touchpoint_title: "Mood board approval" },
    ]);
    await expect(db.exec(`UPDATE onboarding_tasks SET status='complete' WHERE id='${T_BUY}'`)).rejects.toThrow("Waiting on owner: Mood board approval");
    // The existing Authorised exception fields release the hold.
    await db.exec(`UPDATE onboarding_tasks SET exception_reason='Owner approved by phone' WHERE id='${T_BUY}'`);
    await db.exec(`UPDATE onboarding_tasks SET status='complete' WHERE id='${T_BUY}'`);
    await db.exec(`INSERT INTO work_items(source_task_id,kind,status) VALUES ('${T_MOOD}','opportunity','complete')`);
    await db.exec(`UPDATE onboarding_tasks SET status='complete' WHERE id='${T_DECOR}'`);
  });

  it("other users cannot read holds", async () => {
    await as(U(99));
    await expect(db.query(`SELECT * FROM onboarding_owner_holds('${HOME}')`)).rejects.toThrow("scope");
    await as(PM);
  });

  it("undo removes the rule and keeps history", async () => {
    await db.exec(read("99-undo.sql"));
    await db.exec(`UPDATE onboarding_tasks SET status='open' WHERE id='${T_DECOR}'; UPDATE onboarding_tasks SET status='complete' WHERE id='${T_DECOR}'`);
    expect((await db.query(`SELECT exception_reason FROM onboarding_tasks WHERE id='${T_BUY}'`)).rows[0].exception_reason).toBe("Owner approved by phone");
  });
});
