import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const DIR = "docs/pending/fern-unlock-two-cards";
const APPLY = readFileSync(`${DIR}/apply.sql`, "utf8");
const UNDO = readFileSync(`${DIR}/undo.sql`, "utf8");

const EMILY = "98bd6696-4018-4965-b645-0471c5ae3925";
const RACHEL = "80c6e551-e370-4ab3-bdfd-1cd7f5c39448";
const MIKE = "b3b78d70-190f-4984-bc2f-a263a74f4ad9";
const PROP = "e0fc2763-1186-4b5a-9866-2bd9ff86f55d";
const PROG = "c4f09fc4-7c10-4f35-964d-ed183d7691d7";
const OWNER_REC = "00000000-0000-4000-8000-000000000101";

const A26_PC = "37beb83c-2042-4fdd-9496-a3bf7acdf36f";
const A39_PC = "05b04cca-e60d-4260-a2d0-713ccbc3be56";
const P03_PC = "a6155c71-23bb-4a02-9816-dede2da02501";
const P04_PC = "0a99793c-258f-4c5f-85c0-a70fd63272f6";
const A30_PC = "2803b8b6-7ae6-4b05-b88c-8e6df76b0e6f";

const A26_REV = "a06a2d29-172b-4fe2-a311-1b7f7db4aeb8";
const A39_REV = "0d2f3573-7c6a-40b9-b390-c78d66600546";
const P03_REV = "895ce6fd-5e4b-4637-86aa-cd7efbe17797";
const P04_REV = "1524f70c-32da-4798-b0d8-acd983cc7dc4";
const A30_REV = "a5129776-df93-49c4-9816-ea312d2c3271";

const TASK_FLOOR = "2482d004-b725-4818-ae4f-8ea469a46065";
const TASK_PMA = "0f064f47-a557-43fb-831c-1ee7e63f22ba";

const SCHEMA = `
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('test.uid', true), '')::uuid $$;

CREATE TABLE public.property_owners(id uuid PRIMARY KEY, active boolean NOT NULL DEFAULT true);
CREATE TABLE public.properties(id uuid PRIMARY KEY, name text, owner_record_id uuid, is_demo boolean DEFAULT false);
CREATE TABLE public.owner_programs(id uuid PRIMARY KEY, property_id uuid, owner_record_id uuid, owner_user_id uuid,
  status text, archived_at timestamptz, is_demo boolean DEFAULT false, notify_email boolean DEFAULT true);
CREATE TABLE public.program_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, user_id uuid, role text, removed_at timestamptz);
CREATE TABLE public.owner_program_properties(program_id uuid, property_id uuid, inclusion_status text, is_demo boolean DEFAULT false);
CREATE TABLE public.ao_home_plan_settings(property_id uuid PRIMARY KEY, automated boolean NOT NULL DEFAULT false);
CREATE TABLE public.ao_library_cards(id uuid PRIMARY KEY, code text UNIQUE, title text, lane text, owner_needed boolean,
  cutoff_rule text, deadline_business_days int, deadline_calendar_days int, cutoff_business_days int,
  opens_text text, what_text text, why_text text, stage_window text DEFAULT 'pre_close', output_fields jsonb DEFAULT '[]'::jsonb,
  once_per_owner boolean DEFAULT false, meeting_type text, repeat_rule text, how_text text, required_output text, documentation_note text);
CREATE TABLE public.owner_reviews(id uuid PRIMARY KEY, program_id uuid, property_id uuid, ticket_id uuid,
  title text, status text, available_from timestamptz, respond_by date, recommendation text, outcome text,
  responded_at timestamptz, updated_at timestamptz, auto_ticket boolean DEFAULT false, is_demo boolean DEFAULT false);
CREATE TABLE public.owner_time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), review_id uuid);
CREATE TABLE public.ao_home_plan_cards(id uuid PRIMARY KEY, property_id uuid, program_id uuid, card_id uuid,
  owner_review_id uuid, join_outcome text, unlocked_at timestamptz, unlocked_by uuid, deadline_at timestamptz,
  reminder_at timestamptz, reminder_sent_at timestamptz, cutoff_at timestamptz, expired_at timestamptz, owner_completed_at timestamptz);
CREATE TABLE public.onboarding_tasks(id uuid PRIMARY KEY, property_id uuid, title text, status text);
CREATE TABLE public.owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, owner_user_id uuid,
  review_id uuid, ticket_id uuid, kind text, priority text, title text, body text, action_path text,
  email_status text, sms_status text, is_demo boolean DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid, action text,
  entity_type text, entity_id uuid, entity_label text, reason text, before_value jsonb, after_value jsonb, created_at timestamptz DEFAULT now());

CREATE FUNCTION public.is_internal_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1 = '${EMILY}'::uuid $$;
CREATE FUNCTION private.owner_program_live(text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT $1 IN ('active','target_reached') $$;
CREATE FUNCTION private.owner_current_property_for_actor(_actor uuid, _prop uuid, _prog uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM public.owner_programs p WHERE p.id=_prog AND p.owner_user_id=_actor)
      OR EXISTS(SELECT 1 FROM public.program_members m WHERE m.program_id=_prog AND m.user_id=_actor AND m.removed_at IS NULL) $$;
CREATE FUNCTION private.ao_add_business_days(d date, n int) RETURNS date LANGUAGE sql IMMUTABLE AS $$ SELECT d + n $$;
CREATE FUNCTION private.ao_central(d date, h int) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT (d::timestamp + make_interval(hours => h)) AT TIME ZONE 'America/Chicago' $$;

CREATE FUNCTION private.ao_unlock(_plan_card uuid, _actor uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE pc public.ao_home_plan_cards; c public.ao_library_cards; start_d date; dl date; flex boolean; prev_flag text;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id = _plan_card FOR UPDATE;
  IF NOT FOUND OR pc.join_outcome <> 'locked' OR pc.unlocked_at IS NOT NULL THEN RETURN false; END IF;
  SELECT * INTO c FROM public.ao_library_cards WHERE id = pc.card_id;
  start_d := (now() AT TIME ZONE 'America/Chicago')::date;
  flex := c.lane = 'flexible' OR c.cutoff_rule = 'none';
  dl := CASE WHEN NOT c.owner_needed THEN NULL
             WHEN c.deadline_business_days IS NOT NULL THEN private.ao_add_business_days(start_d, c.deadline_business_days)
             WHEN c.deadline_calendar_days IS NOT NULL THEN start_d + c.deadline_calendar_days END;
  UPDATE public.ao_home_plan_cards SET unlocked_at = now(), unlocked_by = _actor,
    deadline_at = CASE WHEN dl IS NOT NULL THEN private.ao_central(dl, 17) END,
    reminder_at = CASE WHEN dl IS NOT NULL AND NOT flex THEN private.ao_central(private.ao_add_business_days(dl, -1), 17) END,
    cutoff_at = CASE WHEN dl IS NOT NULL AND NOT flex THEN private.ao_central(private.ao_add_business_days(dl, greatest(1, c.cutoff_business_days)), 9) END
  WHERE id = pc.id;
  prev_flag := current_setting('resolve.ao_engine_item_update', true);
  PERFORM set_config('resolve.ao_engine_item_update', 'on', true);
  UPDATE public.owner_reviews SET status = 'awaiting_owner', available_from = now(), respond_by = dl,
    recommendation = c.why_text, updated_at = now()
  WHERE id = pc.owner_review_id;
  PERFORM set_config('resolve.ao_engine_item_update', coalesce(prev_flag, ''), true);
  RETURN true;
END $$;

CREATE FUNCTION public.notify_owner_of_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE prog record;
BEGIN
  IF NEW.status <> 'awaiting_owner' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'awaiting_owner' THEN RETURN NEW; END IF;
  IF coalesce(current_setting('resolve.owner_release_batch', true), '') = 'on' THEN RETURN NEW; END IF;
  SELECT p.* INTO prog FROM public.owner_programs p JOIN public.property_owners o ON o.id = p.owner_record_id AND o.active
  WHERE p.id = NEW.program_id AND (p.status = 'pending' OR private.owner_program_live(p.status)) AND p.archived_at IS NULL AND p.is_demo = coalesce(NEW.is_demo, false);
  IF NOT FOUND THEN RETURN NEW; END IF;
  INSERT INTO public.owner_notifications(program_id, owner_user_id, review_id, ticket_id, kind, priority, title, body, action_path, email_status, sms_status, is_demo)
  VALUES (prog.id, prog.owner_user_id, NEW.id, NEW.ticket_id, 'review_ready', 'p3', 'Participation opportunity ready',
    'Open your owner portal.', '/owner', CASE WHEN prog.notify_email AND NOT prog.is_demo THEN 'pending' ELSE 'skipped' END, 'skipped', prog.is_demo);
  RETURN NEW;
END $$;

CREATE TRIGGER owner_reviews_notify_owner AFTER INSERT OR UPDATE ON public.owner_reviews
  FOR EACH ROW WHEN (NOT NEW.auto_ticket) EXECUTE FUNCTION public.notify_owner_of_review();

CREATE FUNCTION public.ao_process_clocks(_now timestamptz DEFAULT now()) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; reminders int := 0;
BEGIN
  FOR r IN SELECT pc.*, c.title, p.owner_user_id, p.is_demo prog_demo, coalesce(pr.is_demo, false) prop_demo
    FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id = pc.card_id
    JOIN public.owner_programs p ON p.id = pc.program_id JOIN public.ao_home_plan_settings s ON s.property_id = pc.property_id AND s.automated
    LEFT JOIN public.properties pr ON pr.id = pc.property_id
    WHERE pc.unlocked_at IS NOT NULL AND pc.owner_completed_at IS NULL AND pc.expired_at IS NULL
      AND c.lane <> 'flexible' AND pc.deadline_at IS NOT NULL
      AND pc.reminder_at IS NOT NULL AND _now >= pc.reminder_at AND pc.reminder_sent_at IS NULL
  LOOP
    UPDATE public.ao_home_plan_cards SET reminder_sent_at = _now WHERE id = r.id;
    INSERT INTO public.owner_notifications(program_id, owner_user_id, review_id, kind, priority, title, body, email_status, is_demo)
    VALUES (r.program_id, r.owner_user_id, r.owner_review_id, 'review_ready', 'p3', 'Reminder: ' || r.title, 'Waiting.', 'pending', false);
    reminders := reminders + 1;
  END LOOP;
  RETURN jsonb_build_object('reminders', reminders, 'expired', 0);
END $$;

CREATE FUNCTION public.ao_owner_portal_plan(_program uuid)
RETURNS TABLE(plan_card_id uuid, code text, title text, unlocked_at timestamptz, owner_review_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT pc.id, c.code, c.title, pc.unlocked_at, pc.owner_review_id
  FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id = pc.card_id
  JOIN public.ao_home_plan_settings s ON s.property_id = pc.property_id AND s.automated
  WHERE pc.program_id = _program AND pc.join_outcome IN ('locked','open') AND auth.uid() IS NOT NULL
    AND (private.owner_current_property_for_actor(auth.uid(), pc.property_id, _program) OR public.is_internal_staff(auth.uid()))
  ORDER BY c.code $$;
`;

let db: PGlite;

describe("fern-unlock-two-cards staged SQL", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SCHEMA);
    await db.exec(`
      INSERT INTO public.property_owners(id, active) VALUES ('${OWNER_REC}', true);
      INSERT INTO public.properties(id, name, owner_record_id, is_demo) VALUES ('${PROP}', '3400 N Fern Avenue', '${OWNER_REC}', false);
      INSERT INTO public.owner_programs(id, property_id, owner_record_id, owner_user_id, status, is_demo, notify_email)
        VALUES ('${PROG}', '${PROP}', '${OWNER_REC}', '${RACHEL}', 'active', false, true);
      INSERT INTO public.program_members(program_id, user_id, role) VALUES ('${PROG}', '${RACHEL}', 'primary'), ('${PROG}', '${MIKE}', 'co_owner');
      INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, is_demo) VALUES ('${PROG}', '${PROP}', 'included', false);
      INSERT INTO public.ao_home_plan_settings(property_id, automated) VALUES ('${PROP}', true);
      INSERT INTO public.ao_library_cards(id, code, title, lane, owner_needed, cutoff_rule, deadline_business_days, cutoff_business_days, opens_text, why_text) VALUES
        ('60f4a24c-0dda-4f7c-bc74-cab9bab3b362', 'A26', 'Review the floor plan', 'critical', true, 'next_business_day_9am', 2, 1, 'Locked until ARHA uploads the floor plan', 'Floor plan why'),
        ('57fa232c-f0a8-4718-967e-e65de509b2b9', 'A39', 'Review and sign the homeowner service agreement', 'critical', true, 'next_business_day_9am', 3, 1, 'Locked until ARHA sends the agreement', 'Agreement why'),
        ('00000000-0000-4000-8000-000000000203', 'P03', 'Choose towels, linens and guest supplies', 'critical', true, 'next_business_day_9am', 2, 1, 'Locked until ARHA shares bed sizes', 'P03 why'),
        ('00000000-0000-4000-8000-000000000204', 'P04', 'Choose kitchen and household items', 'critical', true, 'next_business_day_9am', 2, 1, 'Locked until ARHA shares occupancy', 'P04 why'),
        ('00000000-0000-4000-8000-000000000230', 'A30', 'Decide on a substitution or scope change', 'triggered', true, 'next_business_day_9am', 2, 1, 'Locked until ARHA issues the change', 'A30 why');
      INSERT INTO public.owner_reviews(id, program_id, property_id, title, status, recommendation, updated_at) VALUES
        ('${A26_REV}', '${PROG}', '${PROP}', 'Review the floor plan', 'prepared', 'Coming soon: waiting on ARHA to Locked until ARHA uploads the floor plan', '2026-11-25 18:12:22.437368+00'),
        ('${A39_REV}', '${PROG}', '${PROP}', 'Review and sign the homeowner service agreement', 'prepared', 'Coming soon: waiting on ARHA to Locked until ARHA sends the agreement', '2026-11-25 18:12:22.437368+00'),
        ('${P03_REV}', '${PROG}', '${PROP}', 'Choose towels, linens and guest supplies', 'prepared', 'Coming soon', '2026-11-25 18:12:22.437368+00'),
        ('${P04_REV}', '${PROG}', '${PROP}', 'Choose kitchen and household items', 'prepared', 'Coming soon', '2026-11-25 18:12:22.437368+00'),
        ('${A30_REV}', '${PROG}', '${PROP}', 'Decide on a substitution or scope change', 'prepared', 'Coming soon', '2026-11-25 18:12:22.437368+00');
      INSERT INTO public.ao_home_plan_cards(id, property_id, program_id, card_id, owner_review_id, join_outcome) VALUES
        ('${A26_PC}', '${PROP}', '${PROG}', '60f4a24c-0dda-4f7c-bc74-cab9bab3b362', '${A26_REV}', 'locked'),
        ('${A39_PC}', '${PROP}', '${PROG}', '57fa232c-f0a8-4718-967e-e65de509b2b9', '${A39_REV}', 'locked'),
        ('${P03_PC}', '${PROP}', '${PROG}', '00000000-0000-4000-8000-000000000203', '${P03_REV}', 'locked'),
        ('${P04_PC}', '${PROP}', '${PROG}', '00000000-0000-4000-8000-000000000204', '${P04_REV}', 'locked'),
        ('${A30_PC}', '${PROP}', '${PROG}', '00000000-0000-4000-8000-000000000230', '${A30_REV}', 'locked');
      INSERT INTO public.onboarding_tasks(id, property_id, title, status) VALUES
        ('${TASK_FLOOR}', '${PROP}', 'Upload the floor plans', 'open'),
        ('${TASK_PMA}', '${PROP}', 'Send the Property Management Agreement through DocuSign', 'open');
    `);
  });

  afterAll(async () => { await db.close(); });

  it("unlocks only A26 and A39 for Rachel and Mike with zero notices, zero reminders, and untouched tasks/other cards", async () => {
    await db.exec(APPLY);

    const cards = (await db.query<{ code: string; unlocked_at: string | null; reminder_at: string | null; cutoff_at: string | null; status: string }>(`
      SELECT c.code, pc.unlocked_at, pc.reminder_at, pc.cutoff_at, r.status
      FROM public.ao_home_plan_cards pc
      JOIN public.ao_library_cards c ON c.id = pc.card_id
      JOIN public.owner_reviews r ON r.id = pc.owner_review_id
      ORDER BY c.code
    `)).rows;
    const byCode = Object.fromEntries(cards.map((r) => [r.code, r]));

    expect(byCode["A26"]?.unlocked_at).not.toBeNull();
    expect(byCode["A26"]?.status).toBe("awaiting_owner");
    expect(byCode["A26"]?.reminder_at).toBeNull();
    expect(byCode["A26"]?.cutoff_at).toBeNull();

    expect(byCode["A39"]?.unlocked_at).not.toBeNull();
    expect(byCode["A39"]?.status).toBe("awaiting_owner");
    expect(byCode["A39"]?.reminder_at).toBeNull();
    expect(byCode["A39"]?.cutoff_at).toBeNull();

    // Untouched cards stay locked
    for (const code of ["P03", "P04", "A30"]) {
      expect(byCode[code]?.unlocked_at).toBeNull();
      expect(byCode[code]?.status).toBe("prepared");
    }

    // Both Rachel (primary) and Mike (co-owner) see A26 and A39 as open
    for (const uid of [RACHEL, MIKE]) {
      await db.query("SELECT set_config('test.uid', $1, false)", [uid]);
      const portal = (await db.query<{ code: string; unlocked_at: string | null }>(
        "SELECT code, unlocked_at FROM public.ao_owner_portal_plan($1) WHERE code IN ('A26','A39') ORDER BY code",
        [PROG],
      )).rows;
      expect(portal.map((p) => p.code)).toEqual(["A26", "A39"]);
      expect(portal.every((p) => p.unlocked_at !== null)).toBe(true);
    }

    // Zero owner notifications immediately AND zero reminders even 10 days later
    const notifsNow = (await db.query<{ n: number }>("SELECT count(*)::int n FROM public.owner_notifications")).rows[0]?.n;
    expect(notifsNow).toBe(0);
    const clocks = (await db.query<{ r: { reminders: number } }>("SELECT public.ao_process_clocks(now() + interval '10 days') r")).rows[0]?.r;
    expect(clocks?.reminders).toBe(0);
    const notifsLater = (await db.query<{ n: number }>("SELECT count(*)::int n FROM public.owner_notifications")).rows[0]?.n;
    expect(notifsLater).toBe(0);

    // Onboarding tasks remain open
    const tasks = (await db.query<{ status: string }>("SELECT status FROM public.onboarding_tasks ORDER BY id")).rows;
    expect(tasks.every((t) => t.status === "open")).toBe(true);

    // Audit row written
    const audits = (await db.query<{ action: string }>("SELECT action FROM public.audit_log WHERE action = 'ao.manual_card_unlock'")).rows;
    expect(audits).toHaveLength(1);
  });

  it("refuses a repeat apply and supports exact guarded undo", async () => {
    await expect(db.exec(APPLY)).rejects.toThrow("Preflight failed");

    await db.exec(UNDO);
    const reverted = (await db.query<{ code: string; unlocked_at: string | null; status: string; recommendation: string }>(`
      SELECT c.code, pc.unlocked_at, r.status, r.recommendation
      FROM public.ao_home_plan_cards pc
      JOIN public.ao_library_cards c ON c.id = pc.card_id
      JOIN public.owner_reviews r ON r.id = pc.owner_review_id
      WHERE c.code IN ('A26', 'A39') ORDER BY c.code
    `)).rows;
    expect(reverted.every((r) => r.unlocked_at === null && r.status === "prepared")).toBe(true);
    expect(reverted[0]?.recommendation).toBe("Coming soon: waiting on ARHA to Locked until ARHA uploads the floor plan");
    expect(reverted[1]?.recommendation).toBe("Coming soon: waiting on ARHA to Locked until ARHA sends the agreement");

    // Re-apply and verify undo refuses once homeowner responds
    await db.exec(APPLY);
    await db.query("UPDATE public.owner_reviews SET responded_at = now() WHERE id = $1", [A26_REV]);
    await expect(db.exec(UNDO)).rejects.toThrow("Cannot undo");
  });
});