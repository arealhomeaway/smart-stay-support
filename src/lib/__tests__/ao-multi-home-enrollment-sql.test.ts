import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const DIR = "docs/pending/ao-multi-home-enrollment";
const CAPTURED = readFileSync(`${DIR}/captured-live.sql`, "utf8");
const APPLY = readFileSync(`${DIR}/apply.sql`, "utf8");
const UNDO = readFileSync(`${DIR}/undo.sql`, "utf8");

const EMILY = "98bd6696-4018-4965-b645-0471c5ae3925";
const DIRECTOR = "40de2f41-5596-4ec1-98d7-29e16549a25f";
const PM = "00000000-0000-4000-8000-000000000099";
const OWNER_REC = "6e9e5f63-187f-488f-bd52-95a4e1448492";
const OTHER_OWNER = "00000000-0000-4000-8000-000000000888";
const PROG = "f33946eb-ccdb-4466-b045-59994f48c1d6";

const HOME_AVERY = "65f2da3c-95ef-4573-9071-56169cee6b88";
const HOME_159 = "c74ff185-daaa-4551-9268-2a51a56e81ae";
const HOME_ASTER = "c469d274-9871-40a7-a579-529cbe8d20ac";
const HOME_FOURTH = "00000000-0000-4000-8000-000000000404";
const HOME_FIFTH = "00000000-0000-4000-8000-000000000405";
const HOME_OTHER_OWNER = "00000000-0000-4000-8000-000000000406";

const ITEM_159 = "6405e30d-bf16-47a7-9c9b-085770aabffa";
const ITEM_ASTER = "c11b09a6-718f-48f3-b38d-6997dbf967a5";

const SCHEMA = `
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE TYPE public.app_role AS ENUM ('admin','manager','tech','vendor','owner','onboarding');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('test.uid', true), ''))::uuid $$;

CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
CREATE TABLE public.functional_roles(code text, current_seat_holder uuid);
CREATE FUNCTION public.has_role(_u uuid, _r public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = _u AND role = _r) $$;
CREATE FUNCTION public.is_onboarding_director(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM public.functional_roles WHERE code IN ('onboarding_director','director_onboarding','director_ops') AND current_seat_holder = _u) $$;
CREATE FUNCTION private.is_active_owner_authority(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT _u IS NOT NULL AND (coalesce(public.has_role(_u, 'admin'), false) OR coalesce(public.is_onboarding_director(_u), false)) $$;

CREATE TABLE public.property_owners(id uuid PRIMARY KEY, active boolean NOT NULL DEFAULT true, name text);
CREATE TABLE public.properties(id uuid PRIMARY KEY, name text, owner_record_id uuid, is_demo boolean DEFAULT false, archived_at timestamptz, planned_closing_on date, actual_closing_on date);
CREATE TABLE public.owner_programs(id uuid PRIMARY KEY, property_id uuid, owner_record_id uuid, owner_user_id uuid, status text, started_on date, ends_on date, is_demo boolean DEFAULT false, archived_at timestamptz);
CREATE TABLE public.owner_program_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, property_id uuid,
  inclusion_status text DEFAULT 'included', closing_date date, closing_confirmed boolean DEFAULT false,
  added_by uuid, added_on date DEFAULT current_date, is_demo boolean DEFAULT false, archived_at timestamptz);
CREATE TABLE public.owner_program_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, property_id uuid, kind text, summary text, actor_id uuid, detail jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE public.active_owner_enrollment_contexts(transaction_id bigint, actor_id uuid, property_id uuid, request_id uuid, step text);
CREATE TABLE public.active_owner_setup_items(id uuid PRIMARY KEY, property_id uuid, kind text, status text, attempts int, closed_at timestamptz, close_reason text, updated_at timestamptz);
CREATE TABLE public.ao_home_plan_settings(property_id uuid PRIMARY KEY, automated boolean NOT NULL DEFAULT false, updated_by uuid, updated_at timestamptz);
CREATE TABLE public.ao_home_plan_cards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, property_id uuid);
CREATE TABLE public.owner_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, property_id uuid);
CREATE TABLE public.owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, kind text, email_status text);
CREATE TABLE public.owner_welcome_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, property_id uuid, status text);
CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid, action text, entity_type text, entity_id uuid, entity_label text, reason text, after_value jsonb, created_at timestamptz DEFAULT now());

CREATE FUNCTION private.auto_enrollment_scope(_property_id uuid, _program_id uuid, _steps text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.active_owner_enrollment_contexts c
    JOIN public.properties h ON h.id = c.property_id
    WHERE c.transaction_id = txid_current()
      AND c.actor_id = auth.uid()
      AND c.step = ANY(_steps)
      AND (_property_id IS NULL OR c.property_id = _property_id)
      AND (_program_id IS NULL OR EXISTS(
        SELECT 1 FROM public.owner_programs p
        WHERE p.id = _program_id AND p.owner_record_id = h.owner_record_id AND p.is_demo = h.is_demo AND p.archived_at IS NULL
      ))
  ) $$;

-- Simulate ao_enrollment_changed: if ao_home_plan_settings is absent, it would queue ao_plan_ready!
CREATE FUNCTION private.ao_enrollment_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.inclusion_status = 'included' AND NEW.archived_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.ao_home_plan_settings WHERE property_id = NEW.property_id) THEN
    INSERT INTO public.owner_notifications(program_id, kind, email_status) VALUES (NEW.program_id, 'ao_plan_ready', 'held');
  END IF;
  RETURN NULL;
END $$;
`;

let db: PGlite;

describe("ao-multi-home-enrollment staged SQL", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SCHEMA);
    await db.exec(CAPTURED);
    await db.exec(`
      CREATE TRIGGER enrollment_activation_guard BEFORE INSERT OR DELETE OR UPDATE OF program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo, archived_at
        ON public.owner_program_properties FOR EACH ROW EXECUTE FUNCTION public.guard_owner_enrollment_activation();
      CREATE TRIGGER ao_enrollment_changed AFTER INSERT OR UPDATE OF inclusion_status, archived_at
        ON public.owner_program_properties FOR EACH ROW EXECUTE FUNCTION private.ao_enrollment_changed();

      INSERT INTO public.user_roles VALUES ('${EMILY}', 'admin'), ('${DIRECTOR}', 'onboarding'), ('${PM}', 'onboarding');
      INSERT INTO public.functional_roles VALUES ('director_onboarding', '${DIRECTOR}');
      INSERT INTO public.property_owners VALUES ('${OWNER_REC}', true, 'Runk 159th OK LLC'), ('${OTHER_OWNER}', true, 'Other Owner');
      INSERT INTO public.properties(id, name, owner_record_id, is_demo, planned_closing_on) VALUES
        ('${HOME_AVERY}', '13800 N. Avery Ln. (7D Max)', '${OWNER_REC}', false, NULL),
        ('${HOME_159}', '7408 N 159th East Ave (7D Max)', '${OWNER_REC}', false, '2027-01-18'),
        ('${HOME_ASTER}', '6619 S. Aster Ave. (7D Max)', '${OWNER_REC}', false, '2027-01-29'),
        ('${HOME_FOURTH}', '4th Runk Home', '${OWNER_REC}', false, '2027-02-15'),
        ('${HOME_FIFTH}', '5th Runk Home', '${OWNER_REC}', false, NULL),
        ('${HOME_OTHER_OWNER}', 'Other Owner Home', '${OTHER_OWNER}', false, '2027-02-15');
      INSERT INTO public.owner_programs(id, property_id, owner_record_id, status, started_on, ends_on, is_demo)
        VALUES ('${PROG}', '${HOME_AVERY}', '${OWNER_REC}', 'active', '2027-01-08', '2027-12-31', false);
      INSERT INTO public.ao_home_plan_settings(property_id, automated, updated_by) VALUES ('${HOME_AVERY}', false, '${DIRECTOR}');
      SELECT set_config('request.jwt.claim.sub', '${EMILY}', false);
      INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo)
        VALUES ('${PROG}', '${HOME_AVERY}', 'included', '2027-01-08', true, false);
      UPDATE public.owner_program_properties SET closing_confirmed = false WHERE property_id = '${HOME_AVERY}';
      SELECT set_config('request.jwt.claim.sub', '', false);
      INSERT INTO public.owner_welcome_messages(program_id, property_id, status) VALUES ('${PROG}', '${HOME_AVERY}', 'sent');
      INSERT INTO public.active_owner_setup_items(id, property_id, kind, status, attempts) VALUES
        ('${ITEM_159}', '${HOME_159}', 'needs_attention', 'open', 291),
        ('${ITEM_ASTER}', '${HOME_ASTER}', 'needs_attention', 'open', 20);
    `);
  });

  afterAll(async () => { await db.close(); });

  it("reproduces both blockers before apply.sql", async () => {
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [DIRECTOR]);
    await expect(db.query(
      "INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo) VALUES ($1,$2,'included','2027-01-18',false,false)",
      [PROG, HOME_159],
    )).rejects.toThrow("administrator approval");

    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [EMILY]);
    await expect(db.query(
      "INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo) VALUES ($1,$2,'included','2027-01-18',false,false)",
      [PROG, HOME_159],
    )).rejects.toThrow("Confirm the property's closing date");
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
  });

  it("applies cleanly: enrolls both Runk homes, closes setup items, sends zero notices/welcomes, and lets Directors & auto-enroll add homes without confirmed closing", async () => {
    await db.exec(APPLY);

    // 3 included homes in the one Runk program
    const included = (await db.query<{ property_id: string; closing_date: string | null; closing_confirmed: boolean }>(`
      SELECT property_id, closing_date::text, closing_confirmed
      FROM public.owner_program_properties
      WHERE program_id = $1 AND inclusion_status = 'included' AND archived_at IS NULL
      ORDER BY property_id
    `, [PROG])).rows;
    expect(included).toHaveLength(3);
    expect(included.map((r) => r.property_id).sort()).toEqual([HOME_AVERY, HOME_ASTER, HOME_159].sort());

    // Both setup items closed
    const items = (await db.query<{ status: string }>("SELECT status FROM public.active_owner_setup_items ORDER BY id")).rows;
    expect(items.every((i) => i.status === "closed")).toBe(true);

    // Zero owner notifications and no new welcome messages
    const notifs = (await db.query<{ n: number }>("SELECT count(*)::int n FROM public.owner_notifications")).rows[0]?.n;
    const welcomes = (await db.query<{ n: number }>("SELECT count(*)::int n FROM public.owner_welcome_messages")).rows[0]?.n;
    expect(notifs).toBe(0);
    expect(welcomes).toBe(1);

    // Director of Onboarding can add a 4th home without a confirmed closing date
    await db.query("INSERT INTO public.ao_home_plan_settings(property_id, automated) VALUES ($1, false), ($2, false)", [HOME_FOURTH, HOME_FIFTH]);
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [DIRECTOR]);
    await db.query(
      "INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo) VALUES ($1,$2,'included','2027-02-15',false,false)",
      [PROG, HOME_FOURTH],
    );

    // Non-admin staff outside automatic enrollment is STILL blocked
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [PM]);
    await expect(db.query(
      "INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo) VALUES ($1,$2,'included',NULL,false,false)",
      [PROG, HOME_FIFTH],
    )).rejects.toThrow("Director, an Admin, or automatic Active Owner setup");

    // Non-admin staff INSIDE automatic enrollment context succeeds even with NULL closing_date and closing_confirmed = false
    await db.exec(`
      BEGIN;
      SELECT set_config('request.jwt.claim.sub', '${PM}', true);
      INSERT INTO public.active_owner_enrollment_contexts(transaction_id, actor_id, property_id, request_id, step)
        VALUES (txid_current(), '${PM}', '${HOME_FIFTH}', gen_random_uuid(), 'enrollment');
      INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo)
        VALUES ('${PROG}', '${HOME_FIFTH}', 'included', NULL, false, false);
      DELETE FROM public.active_owner_enrollment_contexts WHERE transaction_id = txid_current();
      COMMIT;
    `);

    // Wrong canonical owner is still blocked even for Admin
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [EMILY]);
    await expect(db.query(
      "INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo) VALUES ($1,$2,'included','2027-02-15',false,false)",
      [PROG, HOME_OTHER_OWNER],
    )).rejects.toThrow("same canonical Owner");
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
  });

  it("undo restores the original guard and reopens both setup items", async () => {
    await db.exec(UNDO);
    const items = (await db.query<{ status: string }>("SELECT status FROM public.active_owner_setup_items ORDER BY id")).rows;
    expect(items.every((i) => i.status === "open")).toBe(true);

    // Director is blocked again after undo
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [DIRECTOR]);
    await expect(db.query(
      "INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, is_demo) VALUES ($1,$2,'included','2027-01-18',false,false)",
      [PROG, HOME_159],
    )).rejects.toThrow("administrator approval");
  });
});