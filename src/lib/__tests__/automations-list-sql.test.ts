// @ts-nocheck: isolated SQL fixture; row shapes are checked by assertions.
import { beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const read = (n: string) => readFileSync(`docs/pending/automations-list/${n}`, "utf8");
const ADMIN = "00000000-0000-4000-8000-000000000001", DIR = "00000000-0000-4000-8000-000000000002",
  SUP = "00000000-0000-4000-8000-000000000003", PC = "00000000-0000-4000-8000-000000000004";
let db: PGlite;
const as = (u: string) => db.exec(`SELECT set_config('test.uid','${u}',false)`);
const fails = async (sql: string) => { try { await db.exec(sql); return false; } catch { return true; } };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA cron;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','manager','tech');
CREATE TABLE public.r(user_id uuid, role text, seat text);
CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.r WHERE user_id=$1 AND role=$2::text) $$;
CREATE FUNCTION private.is_director(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.r WHERE user_id=$1 AND seat='dir') $$;
CREATE FUNCTION public.is_onboarding_director(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION private.sc_is_ops_supervisor(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.r WHERE user_id=$1 AND seat='sup') $$;
CREATE TABLE public.feature_flags(key text PRIMARY KEY, label text, enabled boolean, updated_by uuid);
CREATE TABLE public.audit_log(id uuid DEFAULT gen_random_uuid(), actor_id uuid, action text NOT NULL, entity_type text NOT NULL, entity_id uuid, entity_label text, reason text, before_value jsonb, after_value jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE cron.job(jobid int, jobname text, schedule text, active boolean);
CREATE TABLE cron.job_run_details(jobid int, status text, return_message text, start_time timestamptz);
INSERT INTO public.r VALUES ('${ADMIN}','admin',null),('${DIR}','manager','dir'),('${SUP}','manager','sup'),('${PC}','tech',null);
INSERT INTO public.feature_flags VALUES ('work_map','Work Map',true,null),('email_intake','Email intake',false,null);
INSERT INTO cron.job VALUES (1,'ticket-timed-alerts','* * * * *',true);
INSERT INTO cron.job_run_details VALUES (1,'succeeded','ok',now()-interval '2 minutes'),(1,'failed','boom',now()-interval '1 minute');
`);
  await db.exec(read("00-preflight.sql"));
  await db.exec(read("01-apply.sql"));
});

describe("automations-list package", () => {
  it("Supervisor reads job health; coordinator is refused", async () => {
    await as(SUP);
    const r = await db.query(`SELECT * FROM public.automation_job_health()`);
    expect(r.rows[0]).toMatchObject({ job_name: "ticket-timed-alerts", last_status: "failed", runs_7d: 2, failures_7d: 1 });
    await as(PC);
    expect(await fails(`SELECT * FROM public.automation_job_health()`)).toBe(true);
  });
  it("Director changes a switch with one audit line; Supervisor cannot", async () => {
    await as(SUP);
    expect(await fails(`SELECT public.set_automation_switch('work_map', false)`)).toBe(true);
    await as(DIR);
    await db.exec(`SELECT public.set_automation_switch('work_map', false, 'test')`);
    expect((await db.query(`SELECT enabled FROM public.feature_flags WHERE key='work_map'`)).rows[0].enabled).toBe(false);
    expect((await db.query(`SELECT count(*)::int n FROM public.audit_log WHERE action='automation_switch'`)).rows[0].n).toBe(1);
  });
  it("Admin can edit every switch while Directors retain the protected-switch limit", async () => {
    await as(DIR);
    expect(await fails(`SELECT public.set_automation_switch('email_intake', true)`)).toBe(true);
    await as(ADMIN);
    await db.exec(`SELECT public.set_automation_switch('email_intake', true)`);
    expect((await db.query(`SELECT enabled FROM public.feature_flags WHERE key='email_intake'`)).rows[0].enabled).toBe(true);
  });
  it("undo removes only the new functions", async () => {
    await db.exec(read("99-undo.sql"));
    expect((await db.query(`SELECT to_regprocedure('public.automation_job_health()') f`)).rows[0].f).toBeNull();
    expect((await db.query(`SELECT count(*)::int n FROM public.feature_flags`)).rows[0].n).toBe(2);
  });
});
