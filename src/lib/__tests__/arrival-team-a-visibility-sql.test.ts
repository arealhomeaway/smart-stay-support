import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const D = 'docs/pending/operations-arrival-team-a-visibility';
const A = '00000000-0000-4000-8000-0000000000c1';
const B = '00000000-0000-4000-8000-0000000000c2';
const ADMIN = '00000000-0000-4000-8000-0000000000a1';
const MANAGER = '00000000-0000-4000-8000-0000000000d1';
const HOME = '00000000-0000-4000-8000-000000000101';
type Capture = { functions: Array<{nspname:string; proname:string; args:string; definition:string; acl:string[]}>; policies: Array<{policyname:string; qual:string}> };
const captured = JSON.parse(readFileSync(`${D}/captured-live.json`, 'utf8')) as Capture;
let db: PGlite;
let ticketId: string;
let checkId: string;
async function one<T>(sql:string, args:unknown[] = []):Promise<T> {
  const row = (await db.query<T>(sql,args)).rows[0];
  if (!row) throw new Error('Expected a row');
  return row;
}
async function identity(id:string | null) {
  await db.exec('RESET ROLE; DELETE FROM public.me;');
  if (id) await db.query('INSERT INTO public.me VALUES($1)',[id]);
  await db.exec('SET ROLE authenticated;');
}
async function list(demo = false) {
  return (await one<{rows:Array<{id:string; booked_at:string; status:string}>}>('SELECT public.operations_arrival_list($1) rows',[demo])).rows;
}
async function read() {
  return (await one<{check:Record<string,unknown> | null}>('SELECT public.arrival_check_for_ticket($1) check',[ticketId])).check;
}
describe('Team A arrival visibility, staged isolated apply and undo', () => {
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
    const p = captured.policies.find(p => p.policyname==='Arrival checks by role');
    if (!p) throw new Error('Captured policy missing');
    await db.exec(`ALTER POLICY "Arrival checks by role" ON public.arrival_checks USING (${p.qual});`);
    await db.exec(readFileSync(`${D}/preflight.sql`,'utf8'));
    await db.exec(readFileSync(`${D}/01_visibility.sql`,'utf8'));
  });
  afterAll(async () => {await db.close();});
  beforeEach(async () => {
    await db.exec("RESET ROLE; BEGIN; SELECT set_config('resolve.arrival_check_writing','on',true);");
    ticketId=(await one<{id:string}>('INSERT INTO public.tickets(property_id,is_demo,status) VALUES($1,false,\'open\') RETURNING id',[HOME])).id;
    checkId=(await one<{id:string}>(`INSERT INTO public.arrival_checks(ownerrez_booking_id,property_id,ticket_id,home_label,arrival_on,check_in_at,deadline_at,time_zone,team,status)
      VALUES('visibility-fixture',$1,$2,'1 Maple St',(now() AT TIME ZONE 'America/Chicago')::date,now()+interval '4 hours',now()+interval '3 hours','America/Chicago','guest_experience','open') RETURNING id`,[HOME,ticketId])).id;
    await db.exec("INSERT INTO public.arrival_reservations(ownerrez_booking_id,arrival_on,departure_on,booked_at) VALUES('visibility-fixture',current_date,current_date+3,'2026-12-04T09:12:00Z');");
  });
  afterEach(async () => {await db.exec('ROLLBACK; RESET ROLE;');});

  it('Team A sees unclaimed arrivals with booking time and four stored steps', async () => {
    await identity(A);
    expect((await list())[0]?.id).toBe(checkId);
    expect((await list())[0]?.booked_at).toBe('2026-12-04T09:12:00+00:00');
    expect((await read())?.['team_a_visibility_enabled']).toBe(true);
    expect((await one<{n:number}>('SELECT count(*)::int n FROM public.arrival_checks')).n).toBe(1);
  });
  it('Team A sees an arrival assigned to a different coordinator', async () => {
    await db.query('UPDATE public.tickets SET assigned_to=$1 WHERE id=$2',[B,ticketId]);
    await identity(A); expect((await list())[0]?.id).toBe(checkId); expect(await read()).not.toBeNull();
  });
  it('Team B cannot read arrivals even when assigned or completed by them', async () => {
    await db.query('UPDATE public.tickets SET assigned_to=$1 WHERE id=$2',[B,ticketId]);
    await db.query('UPDATE public.arrival_checks SET completed_by=$1 WHERE id=$2',[B,checkId]);
    await identity(B); expect(await read()).toBeNull();
    expect((await one<{n:number}>('SELECT count(*)::int n FROM public.arrival_checks')).n).toBe(0);
    await expect(list()).rejects.toThrow('Arrival checks are for Team A');
  });
  for (const [label,id] of [['Admin',ADMIN],['Manager',MANAGER]]) it(`retains existing ${label} access`, async () => {
    await identity(id ?? null); expect((await list())[0]?.id).toBe(checkId); expect(await read()).not.toBeNull();
  });
  it('unsigned callers cannot list or read arrivals', async () => {
    await identity(null); expect(await read()).toBeNull(); await expect(list()).rejects.toThrow('Arrival checks are for Team A');
  });
  it('Team B cannot impersonate a Team A identity through the read helper', async () => {
    await identity(B);
    expect((await one<{allowed:boolean}>('SELECT private.can_read_operations_arrivals($1) allowed',[A])).allowed).toBe(false);
  });
  it('other staff without active Team A membership cannot read arrivals', async () => {
    await db.exec("UPDATE public.functional_roles SET active=false WHERE code='ge_day';");
    await identity(A); expect(await read()).toBeNull(); await expect(list()).rejects.toThrow('Arrival checks are for Team A');
  });
  it('canonical Team A pool membership grants access without changing ownership', async () => {
    await db.query("INSERT INTO public.functional_role_members VALUES('ge_day',$1)",[B]);
    await identity(B); expect((await list())[0]?.id).toBe(checkId);
  });
  it('Operations Supervisor retains access through the existing role helper', async () => {
    await db.query("INSERT INTO public.functional_role_members VALUES('ops_supervisor',$1)",[B]);
    await identity(B); expect((await list())[0]?.id).toBe(checkId); expect(await read()).not.toBeNull();
  });
  for (const fn of ['is_director','is_accounting']) it(`retains existing leadership access from ${fn}`, async () => {
    await db.exec(`CREATE OR REPLACE FUNCTION public.${fn}(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT _user_id='${B}'::uuid$$;`);
    await identity(B); expect((await list())[0]?.id).toBe(checkId); expect(await read()).not.toBeNull();
  });
  it('booking details are a narrow projection, not reservation or access-code data', async () => {
    await identity(A);
    const row=(await list())[0];
    if(!row) throw new Error('Expected arrival');
    expect(Object.keys(row).sort()).toEqual(['arrival_on','booked_at','check_in_at','home_label','id','properties','property_id','recheck_flag','status','steps','ticket_id']);
  });
  it('guest confirmation references are scoped to the exact arrival ticket', async () => {
    await db.query("INSERT INTO public.ticket_activity(ticket_id,event_type,external_id) VALUES($1,'arrival_guest_informed','arrival-guest-informed:exact')",[ticketId]);
    await db.exec("INSERT INTO public.ticket_activity(ticket_id,event_type,external_id) VALUES(gen_random_uuid(),'arrival_guest_informed','arrival-guest-informed:other');");
    await identity(A); expect((await read())?.['guest_informed']).toEqual(['arrival-guest-informed:exact']);
  });
  it('anon has no execute permission on the list or shared reader', async () => {
    await db.exec('GRANT USAGE ON SCHEMA public TO anon; SET ROLE anon;');
    await expect(list()).rejects.toThrow('permission denied');
  });
  it('anon cannot invoke the shared workspace reader directly', async () => {
    await db.exec('GRANT USAGE ON SCHEMA public TO anon; SET ROLE anon;');
    await expect(read()).rejects.toThrow('permission denied');
  });
  it('ordinary Team A cannot read test-only checks', async () => {
    await db.exec("SELECT set_config('resolve.arrival_check_writing','on',true); UPDATE public.arrival_checks SET is_test=true;");
    await identity(A); expect(await list()).toEqual([]); expect(await read()).toBeNull();
  });
  it('retains the existing test-only export exception without granting real arrival access', async () => {
    await db.exec(`CREATE OR REPLACE FUNCTION public.is_onboarding_director(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT $1='${B}'::uuid$$;
      SELECT set_config('resolve.arrival_check_writing','on',true); UPDATE public.arrival_checks SET is_test=true;`);
    await identity(B);
    expect((await one<{n:number}>('SELECT count(*)::int n FROM public.arrival_checks')).n).toBe(1);
    expect(await read()).toBeNull();
  });
  it('live list does not include demo arrivals', async () => {
    await db.exec('UPDATE public.tickets SET is_demo=true;');
    await identity(A); expect(await list()).toEqual([]); expect((await list(true))[0]?.id).toBe(checkId);
  });
  it('archived arrivals are not returned by list or shared workspace', async () => {
    await db.exec('UPDATE public.tickets SET archived_at=now();');
    await identity(A); expect(await list()).toEqual([]); expect(await read()).toBeNull();
  });
  it('closed arrivals drop after the check-in day, not while still open', async () => {
    await db.exec("SELECT set_config('resolve.arrival_check_writing','on',true); UPDATE public.arrival_checks SET arrival_on=(now() AT TIME ZONE 'America/Chicago')::date-1;");
    await identity(A); expect((await list())[0]?.id).toBe(checkId);
    await db.exec("RESET ROLE; UPDATE public.arrival_checks SET status='complete';");
    await identity(A); expect(await list()).toEqual([]);
  });
  it('undo restores exact reader, policy and grants without removing arrivals', async () => {
    await db.exec(readFileSync(`${D}/undo/01_visibility.sql`,'utf8'));
    const f=captured.functions.find(f=>f.proname==='arrival_check_for_ticket');
    const p=captured.policies.find(p=>p.policyname==='Arrival checks by role');
    if(!f || !p) throw new Error('Capture missing');
    expect((await one<{definition:string}>("SELECT pg_get_functiondef('public.arrival_check_for_ticket(uuid)'::regprocedure) definition")).definition).toBe(f.definition);
    expect((await one<{qual:string}>("SELECT qual FROM pg_policies WHERE tablename='arrival_checks' AND policyname='Arrival checks by role'")).qual).toBe(p.qual);
    expect((await one<{acl:string[]}>("SELECT array_agg(coalesce(r.rolname,'PUBLIC')||':'||a.privilege_type||':'||a.is_grantable::text ORDER BY coalesce(r.rolname,'PUBLIC')) acl FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a LEFT JOIN pg_roles r ON r.oid=a.grantee WHERE p.oid='public.arrival_check_for_ticket(uuid)'::regprocedure")).acl).toEqual(f.acl);
    expect((await one<{n:number}>('SELECT count(*)::int n FROM public.arrival_checks')).n).toBe(1);
    expect((await one<{f:string|null}>("SELECT to_regprocedure('public.operations_arrival_list(boolean)')::text f")).f).toBeNull();
  });
});