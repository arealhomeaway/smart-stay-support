import { readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";

const APPLY_SQL = readFileSync("docs/pending/runk-start-opportunity-plans/apply.sql", "utf8");
const UNDO_SQL = readFileSync("docs/pending/runk-start-opportunity-plans/undo.sql", "utf8");

const PROGRAM = "f33946eb-ccdb-4466-b045-59994f48c1d6";
const HOME_AVERY = "65f2da3c-95ef-4573-9071-56169cee6b88";
const HOME_159 = "c74ff185-daaa-4551-9268-2a51a56e81ae";
const HOME_ASTER = "c469d274-9871-40a7-a579-529cbe8d20ac";
const ACTOR = "98bd6696-4018-4965-b645-0471c5ae3925";

/** Strip only the live pg_get_functiondef hash guard for isolated PGlite practice. */
function stripLiveHashGuard(sql: string): string {
  return sql.replace(
    /IF md5\(pg_get_functiondef\([\s\S]*?RAISE EXCEPTION 'Preflight failed: an Active Owner plan-start or notice function changed since staging\.';\s*END IF;/,
    "",
  );
}

async function buildPracticeDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS private;
    CREATE TABLE public.properties(id uuid PRIMARY KEY, name text NOT NULL, is_demo boolean NOT NULL DEFAULT false);
    CREATE TABLE public.owner_programs(id uuid PRIMARY KEY, property_id uuid, status text NOT NULL, started_on date, archived_at timestamptz, is_demo boolean NOT NULL DEFAULT false);
    CREATE TABLE public.owner_program_properties(program_id uuid NOT NULL, property_id uuid NOT NULL, inclusion_status text NOT NULL DEFAULT 'included', closing_date date, archived_at timestamptz, PRIMARY KEY (program_id, property_id));
    CREATE TABLE public.ao_home_plan_settings(property_id uuid PRIMARY KEY, automated boolean NOT NULL DEFAULT false, updated_by uuid, updated_at timestamptz);
    CREATE TABLE public.ao_home_plan_settings_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, automated boolean NOT NULL, changed_by uuid, changed_at timestamptz DEFAULT now());
    CREATE TABLE public.ao_library_cards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL, title text NOT NULL, stage_window text NOT NULL DEFAULT 'onboarding_early', lock_rule text NOT NULL DEFAULT 'open', status text NOT NULL DEFAULT 'released', version int NOT NULL DEFAULT 1, why_text text DEFAULT 'Why', opens_text text DEFAULT 'step');
    CREATE TABLE public.owner_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid NOT NULL, property_id uuid NOT NULL, title text NOT NULL, status text NOT NULL, responded_at timestamptz, owner_decision text, owner_response text);
    CREATE TABLE public.ao_home_plan_cards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, program_id uuid NOT NULL, card_id uuid NOT NULL, join_outcome text NOT NULL, owner_review_id uuid REFERENCES public.owner_reviews(id));
    CREATE TABLE public.owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid NOT NULL, review_id uuid, kind text NOT NULL);
    CREATE TABLE public.owner_time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), review_id uuid NOT NULL);
    CREATE TABLE public.ao_contributions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan_card_id uuid NOT NULL);
    CREATE TABLE public.owner_work_saves(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), card_id uuid NOT NULL);
    CREATE TABLE public.owner_request_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), review_id uuid NOT NULL);
    CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid, action text, entity_type text, entity_id uuid, entity_label text, reason text, before_value jsonb, after_value jsonb, created_at timestamptz DEFAULT now());

    CREATE OR REPLACE FUNCTION public.notify_owner_of_review() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF current_setting('resolve.owner_release_batch', true) = 'on' THEN RETURN NEW; END IF;
      IF NEW.status = 'awaiting_owner' THEN
        INSERT INTO public.owner_notifications(program_id, review_id, kind) VALUES (NEW.program_id, NEW.id, 'review_ready');
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER trg_notify_owner_of_review AFTER INSERT OR UPDATE ON public.owner_reviews
      FOR EACH ROW EXECUTE FUNCTION public.notify_owner_of_review();

    CREATE OR REPLACE FUNCTION private.ao_start_home_plan(_property uuid, _actor uuid, _covered_card_ids uuid[] DEFAULT ARRAY[]::uuid[])
    RETURNS jsonb LANGUAGE plpgsql AS $$
    DECLARE r record; rid uuid; opened int := 0; locked int := 0;
    BEGIN
      INSERT INTO public.ao_home_plan_settings(property_id, automated, updated_by, updated_at)
      VALUES (_property, true, _actor, now())
      ON CONFLICT (property_id) DO UPDATE SET automated = true, updated_by = _actor, updated_at = now();
      INSERT INTO public.ao_home_plan_settings_history(property_id, automated, changed_by) VALUES (_property, true, _actor);
      PERFORM set_config('resolve.owner_release_batch', 'on', true);
      FOR r IN SELECT * FROM public.ao_library_cards WHERE status = 'released' ORDER BY code LOOP
        INSERT INTO public.owner_reviews(program_id, property_id, title, status)
        VALUES ('${PROGRAM}', _property, r.title, CASE WHEN r.lock_rule = 'until_linked_step_done' THEN 'prepared' ELSE 'awaiting_owner' END)
        RETURNING id INTO rid;
        INSERT INTO public.ao_home_plan_cards(property_id, program_id, card_id, join_outcome, owner_review_id)
        VALUES (_property, '${PROGRAM}', r.id, CASE WHEN r.lock_rule = 'until_linked_step_done' THEN 'locked' ELSE 'open' END, rid);
        IF r.lock_rule = 'until_linked_step_done' THEN locked := locked + 1; ELSE opened := opened + 1; END IF;
      END LOOP;
      PERFORM set_config('resolve.owner_release_batch', 'off', true);
      RETURN jsonb_build_object('program_id', '${PROGRAM}', 'stage', 'onboarding_early', 'open', opened, 'outcomes', jsonb_build_object('open', opened, 'locked', locked));
    END $$;

    INSERT INTO public.properties(id, name) VALUES
      ('${HOME_AVERY}', '13800 N. Avery Ln. (7D Max)'),
      ('${HOME_159}', '7408 N 159th East Ave (7D Max)'),
      ('${HOME_ASTER}', '6619 S. Aster Ave. (7D Max)');
    INSERT INTO public.owner_programs(id, property_id, status, started_on) VALUES ('${PROGRAM}', '${HOME_AVERY}', 'active', DATE '2027-01-08');
    INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date) VALUES
      ('${PROGRAM}', '${HOME_AVERY}', 'included', DATE '2027-01-08'),
      ('${PROGRAM}', '${HOME_159}', 'included', DATE '2027-01-18'),
      ('${PROGRAM}', '${HOME_ASTER}', 'included', DATE '2027-01-29');
    INSERT INTO public.ao_home_plan_settings(property_id, automated, updated_by) VALUES
      ('${HOME_AVERY}', false, '${ACTOR}'),
      ('${HOME_159}', false, '${ACTOR}'),
      ('${HOME_ASTER}', false, '${ACTOR}');
    INSERT INTO public.ao_library_cards(code, title, lock_rule) VALUES
      ('A01', 'Open card 1', 'open'),
      ('A02', 'Open card 2', 'open'),
      ('A26', 'Locked card 1', 'until_linked_step_done');
  `);
  return db;
}

describe("docs/pending/runk-start-opportunity-plans", () => {
  it("starts both Runk homes silently, leaves Avery untouched, refuses repeat apply, and undoes cleanly", async () => {
    const db = await buildPracticeDb();
    const applySql = stripLiveHashGuard(APPLY_SQL);

    await db.exec(applySql);

    const settings = await db.query<{ property_id: string; automated: boolean }>(
      "SELECT property_id, automated FROM public.ao_home_plan_settings ORDER BY property_id",
    );
    const byId = new Map(settings.rows.map((r) => [r.property_id, r.automated]));
    expect(byId.get(HOME_AVERY)).toBe(false);
    expect(byId.get(HOME_159)).toBe(true);
    expect(byId.get(HOME_ASTER)).toBe(true);

    const counts = await db.query<{ property_id: string; n: number }>(
      "SELECT property_id, count(*)::int AS n FROM public.ao_home_plan_cards GROUP BY property_id",
    );
    const cardsByHome = new Map(counts.rows.map((r) => [r.property_id, r.n]));
    expect(cardsByHome.get(HOME_AVERY)).toBe(undefined);
    expect(cardsByHome.get(HOME_159)).toBe(3);
    expect(cardsByHome.get(HOME_ASTER)).toBe(3);

    const notifs = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.owner_notifications");
    expect(notifs.rows[0]?.n).toBe(0);

    const audits = await db.query<{ action: string }>("SELECT action FROM public.audit_log");
    expect(audits.rows.map((r) => r.action)).toEqual(["ao.runk_plans_started"]);

    await expect(db.exec(applySql)).rejects.toThrow(/automated = false|already have/);

    await db.exec(UNDO_SQL);
    const afterUndoCards = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.ao_home_plan_cards WHERE property_id IN ($1, $2)",
      [HOME_159, HOME_ASTER],
    );
    expect(afterUndoCards.rows[0]?.n).toBe(0);
    const afterUndoSettings = await db.query<{ automated: boolean }>(
      "SELECT automated FROM public.ao_home_plan_settings WHERE property_id IN ($1, $2)",
      [HOME_159, HOME_ASTER],
    );
    expect(afterUndoSettings.rows.every((r) => r.automated === false)).toBe(true);
    const historyRows = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.ao_home_plan_settings_history",
    );
    expect(historyRows.rows[0]?.n).toBe(4);
  }, 15_000);

  it("refuses undo once the homeowner has activity on either home", async () => {
    const db = await buildPracticeDb();
    await db.exec(stripLiveHashGuard(APPLY_SQL));
    await db.exec(`
      UPDATE public.owner_reviews SET responded_at = now()
      WHERE id = (SELECT id FROM public.owner_reviews WHERE property_id = '${HOME_159}' LIMIT 1);
    `);
    await expect(db.exec(UNDO_SQL)).rejects.toThrow(/homeowner activity/);
  }, 15_000);
});