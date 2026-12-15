/** Ops Fix 2: isolated practice of the staged Coming up reader (apply, rules, undo). No live data. */
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const V = 'docs/pending/operations-arrival-team-a-visibility';
const D = 'docs/pending/ops-fix-2-arrival-upcoming';
const A = '00000000-0000-4000-8000-0000000000c1';
const B = '00000000-0000-4000-8000-0000000000c2';
const HOME = '00000000-0000-4000-8000-000000000101';
type Capture = { functions: Array<{nspname:string; proname:string; args:string; definition:string; acl:string[]}>; policies: Array<{policyname:string; qual:string}> };
const captured = JSON.parse(readFileSync(`${V}/captured-live.json`, 'utf8')) as Capture;
let db: PGlite;
async function identity(id:string | null) {
  await db.exec('RESET ROLE; DELETE FROM public.me;');
  if (id) await db.query('INSERT INTO public.me VALUES($1)',[id]);
  await db.exec('SET ROLE authenticated;');
}
type Row = {id:string; arrival_on:string; ticket_id:string|null; deadline_at:string; check_in_at:string};
async function upcoming(demo = false) {
  const r = (await db.query<{rows:Row[]}>('SELECT public.operations_arrival_upcoming($1) rows',[demo])).rows[0];
  return r?.rows ?? [];
}
const stay = (id:string, days:number, extra = '') => db.exec(`INSERT INTO public.arrival_reservations(ownerrez_booking_id,property_id,arrival_on,departure_on,status,booked_at${extra ? ','+extra.split('=')[0] : ''}) VALUES('${id}','${HOME}',(now() AT TIME ZONE 'America/Chicago')::date+${days},(now() AT TIME ZONE 'America/Chicago')::date+${days+3},'active',now()${extra ? ','+extra.split('=')[1] : ''});`);

describe('Ops Fix 2 Coming up reader, staged isolated apply and undo', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync('src/lib/__tests__/arrival-four-steps.fixture.sql','utf8').replace(/\b_u\b/g,'_user_id').replace(/\b_c\b/g,'_code'));
    await db.exec(readFileSync('docs/pending/arrival-check/01_arrival_check.sql','utf8'));
    await db.exec(readFileSync('docs/pending/arrival-check/02_arrival_check_fixes.sql','utf8'));
    await db.exec(readFileSync('drizzle/migrations/0377_arrival_team_a.sql','utf8'));
    await db.exec(`ALTER TABLE public.ticket_activity ADD COLUMN external_id text;
      ALTER TABLE public.properties ADD COLUMN unit text, ADD COLUMN city text, ADD COLUMN state text, ADD COLUMN postal_code text;
      CREATE TABLE public.functional_roles(code text, team text, active boolean, current_seat_holder uuid);
      CREATE TABLE public.functional_role_members(role_code text, user_id uuid);
      CREATE FUNCTION public.is_onboarding_director(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
      INSERT INTO public.functional_roles VALUES('ge_day','guest_experience',true,'${A}'),('po_day','property_operations',true,'${B}');
      ALTER FUNCTION auth.uid() SECURITY DEFINER;
      GRANT USAGE ON SCHEMA public,private,auth TO authenticated;
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;`);
    for (const f of captured.functions) {
      await db.exec(f.definition+';');
      await db.exec(`REVOKE ALL ON FUNCTION ${f.nspname}.${f.proname}(${f.args}) FROM PUBLIC,anon,authenticated,service_role;`);
      for (const a of f.acl) { const role=a.split(':')[0]; if(role && role!=='postgres') await db.exec(`GRANT EXECUTE ON FUNCTION ${f.nspname}.${f.proname}(${f.args}) TO ${role};`); }
    }
    await db.exec(readFileSync(`${V}/01_visibility.sql`,'utf8'));
    const pre = (await db.query<Record<string, unknown>>(readFileSync(`${D}/preflight.sql`,'utf8'))).rows[0]!;
    for (const k of ['not_yet_applied','guard_exists','eligibility_exists','check_in_exists','label_exists']) expect(pre[k]).toBe(true);
    await db.exec('CREATE TABLE IF NOT EXISTS public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), action text, entity_type text, entity_label text, reason text, after_value jsonb, created_at timestamptz DEFAULT now());');
    await db.exec(readFileSync(`${D}/apply.sql`,'utf8'));
  });
  afterAll(async () => {await db.close();});
  beforeEach(async () => { await db.exec('RESET ROLE; BEGIN;'); });
  afterEach(async () => {await db.exec('ROLLBACK; RESET ROLE;');});

  it('lists check-ins in the next 3 days, earliest first, with the deadline 2 hours before check-in', async () => {
    await stay('d2', 2); await stay('d1', 1); await stay('d3', 3);
    await identity(A);
    const rows = await upcoming();
    expect(rows.map(r => r.id)).toEqual(['d1','d2','d3']);
    expect(rows[0]?.ticket_id).toBeNull();
    expect(Date.parse(rows[0]!.check_in_at) - Date.parse(rows[0]!.deadline_at)).toBe(2 * 3600_000);
  });
  it('leaves out today, day 4, cancelled stays, blocks and stays that already have a check', async () => {
    await stay('today', 0); await stay('d4', 4); await stay('ok', 1);
    await stay('gone', 1); await db.exec("UPDATE public.arrival_reservations SET status='canceled' WHERE ownerrez_booking_id='gone';");
    await stay('block', 2, 'is_block=true');
    await identity(A);
    expect((await upcoming()).map(r => r.id)).toEqual(['ok']);
  });
  it('creates and changes nothing', async () => {
    await stay('ok', 1);
    const before = (await db.query<{n:number}>('SELECT (SELECT count(*) FROM public.arrival_checks)::int + (SELECT count(*) FROM public.tickets)::int n')).rows[0]!.n;
    await identity(A); await upcoming(); await db.exec('RESET ROLE;');
    const after = (await db.query<{n:number}>('SELECT (SELECT count(*) FROM public.arrival_checks)::int + (SELECT count(*) FROM public.tickets)::int n')).rows[0]!.n;
    expect(after).toBe(before);
  });
  it('Team B is refused', async () => { await stay('ok', 1); await identity(B); await expect(upcoming()).rejects.toThrow('Arrival checks are for Team A'); });
  it('unsigned callers are refused', async () => { await stay('ok', 1); await identity(null); await expect(upcoming()).rejects.toThrow('Arrival checks are for Team A'); });
  it('the demo view is empty', async () => { await stay('ok', 1); await identity(A); expect(await upcoming(true)).toEqual([]); });
  it('undo removes only the reader', async () => {
    await db.exec(readFileSync(`${D}/undo.sql`,'utf8'));
    expect((await db.query<{gone:boolean}>("SELECT to_regprocedure('public.operations_arrival_upcoming(boolean)') IS NULL gone")).rows[0]!.gone).toBe(true);
    expect((await db.query<{kept:boolean}>("SELECT to_regprocedure('public.operations_arrival_list(boolean)') IS NOT NULL kept")).rows[0]!.kept).toBe(true);
  });
});
