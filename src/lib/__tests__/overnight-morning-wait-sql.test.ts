import { beforeEach, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

/** Help #89 (Emily, Dec 14 2026): overnight Today/Routine wait for the morning shift; Right now unchanged. */
const DIR = "docs/pending/overnight-morning-wait";
const ONCALL = "00000000-0000-4000-8000-000000000008";
const COORD = "00000000-0000-4000-8000-000000000004";

const SCHEMA = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE FUNCTION public.now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT pg_catalog.now() $$;
CREATE TABLE public.coverage_config(id boolean PRIMARY KEY DEFAULT true, timezone text, after_hours_start_minute int, after_hours_end_minute int);
INSERT INTO public.coverage_config VALUES (true, 'America/Chicago', 1320, 480);
CREATE TABLE public.on_shift(user_id uuid);
CREATE FUNCTION public.coordinators_on_shift(_at timestamptz) RETURNS TABLE(user_id uuid) LANGUAGE sql AS $$ SELECT user_id FROM public.on_shift $$;
CREATE FUNCTION public.ticket_route_at(_r text, _w uuid, _at timestamptz) RETURNS TABLE(user_id uuid, role_code text, source text, note text) LANGUAGE sql AS $$
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.on_shift) THEN '${COORD}'::uuid ELSE '${ONCALL}'::uuid END, NULL::text, 'automatic',
         CASE WHEN EXISTS (SELECT 1 FROM public.on_shift) THEN 'Sent to the Property Operations Day on shift.' ELSE 'Came in overnight, so it went to the person on call tonight.' END $$;
CREATE TABLE public.tickets(id serial PRIMARY KEY, status text DEFAULT 'new', priority text, external_source text, functional_role_code text, work_type_id uuid,
  assigned_to uuid, current_action_owner uuid, assignment_source text, assignment_note text, archived_at timestamptz);
CREATE FUNCTION public.auto_assign_ticket() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record; BEGIN
  IF NEW.assignment_source IS NOT NULL THEN RETURN NEW; END IF;
  SELECT * INTO r FROM public.ticket_route_at(NEW.functional_role_code, NEW.work_type_id, now());
  NEW.assigned_to := r.user_id; NEW.current_action_owner := r.user_id; NEW.assignment_source := r.source; NEW.assignment_note := r.note; RETURN NEW; END $$;
CREATE TRIGGER tickets_auto_assign BEFORE INSERT ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.auto_assign_ticket();
`;

let db: PGlite;
const at = async (iso: string) => {
  await db.exec(`CREATE OR REPLACE FUNCTION public.now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT '${iso}'::timestamptz $$;`);
};
const add = async (priority: string, extra = "") =>
  (await db.query<{ assigned_to: string | null; assignment_source: string; assignment_note: string }>(
    `INSERT INTO public.tickets(priority${extra ? ", assignment_source" : ""}) VALUES ('${priority}'${extra ? `, '${extra}'` : ""}) RETURNING assigned_to, assignment_source, assignment_note`)).rows[0]!;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec("SET search_path TO public, pg_catalog;");
  // Test clock: point the staged now() calls at the fixture clock.
  await db.exec(readFileSync(`${DIR}/apply.sql`, "utf8").replace(/\bnow\(\)/g, "public.now()"));
});

describe("overnight morning wait", () => {
  it("Routine and Today overnight wait unassigned for the morning shift", async () => {
    await at("2026-12-07T13:18:00Z"); // 7:18 AM Central
    for (const p of ["p3", "p2"]) {
      const t = await add(p);
      expect(t.assigned_to).toBeNull();
      expect(t.assignment_source).toBe("morning_wait");
    }
  });
  it("Right now overnight still goes to on call", async () => {
    await at("2026-12-07T13:18:00Z");
    expect((await add("p1")).assigned_to).toBe(ONCALL);
  });
  it("daytime and manual tickets are unchanged", async () => {
    await at("2026-12-07T16:00:00Z"); // 10 AM Central
    expect((await add("p3")).assigned_to).toBe(ONCALL);
    await at("2026-12-07T13:18:00Z");
    expect((await add("p3", "manual")).assignment_source).toBe("manual");
  });
  it("a coordinator on shift overnight keeps it", async () => {
    await db.exec(`INSERT INTO public.on_shift VALUES ('${COORD}')`);
    await at("2026-12-07T04:30:00Z"); // 10:30 PM Central
    expect((await add("p3")).assigned_to).toBe(COORD);
  });
  it("the morning pass routes waiting tickets only after the window ends", async () => {
    await at("2026-12-07T13:18:00Z");
    await add("p3");
    expect((await db.query<{ n: number }>("SELECT public.route_morning_waiting() n")).rows[0]!.n).toBe(0);
    await db.exec(`INSERT INTO public.on_shift VALUES ('${COORD}')`);
    await at("2026-12-07T14:05:00Z"); // 8:05 AM Central
    expect((await db.query<{ n: number }>("SELECT public.route_morning_waiting() n")).rows[0]!.n).toBe(1);
    const row = (await db.query<{ assigned_to: string; assignment_note: string }>("SELECT assigned_to, assignment_note FROM public.tickets")).rows[0]!;
    expect(row.assigned_to).toBe(COORD);
    expect(row.assignment_note).toContain("waited for the morning shift");
    expect((await db.query<{ n: number }>("SELECT public.route_morning_waiting() n")).rows[0]!.n).toBe(0);
  });
  it("undo removes everything", async () => {
    await db.exec(readFileSync(`${DIR}/undo.sql`, "utf8"));
    await at("2026-12-07T13:18:00Z");
    expect((await add("p3")).assigned_to).toBe(ONCALL);
  });
});
