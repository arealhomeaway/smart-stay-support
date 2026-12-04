import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const D = 'docs/pending/operations-arrival-four-steps';
const COORD = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const HOME = '00000000-0000-4000-8000-000000000101';
const snapshots = JSON.parse(readFileSync(`${D}/captured-functions.json`,'utf8')) as Array<{nspname:string; proname:string; args:string; definition:string; acl:string[]}>;
let db: PGlite;
let check: {id:string; ticket_id:string};
async function one<T>(sql: string, args: unknown[] = []): Promise<T> {
  const row = (await db.query<T>(sql,args)).rows[0];
  if (!row) throw new Error('Expected a row');
  return row;
}
async function attempted<T>(action: () => Promise<T>): Promise<T> {
  await db.exec('SAVEPOINT expected_attempt');
  try {const result = await action(); await db.exec('RELEASE SAVEPOINT expected_attempt'); return result;}
  catch (error) {await db.exec('ROLLBACK TO SAVEPOINT expected_attempt'); await db.exec('RELEASE SAVEPOINT expected_attempt'); throw error;}
}
async function save(key: string, value = true) {return attempted(() => db.query('SELECT public.save_arrival_check_step($1,$2,$3,NULL)',[check.id,key,value]));}
async function allSteps() {for (const key of ['clean','lock','work_orders','details']) await save(key);}
async function complete(at = '2026-11-20T18:30:00Z') {
  return attempted(() => one<{result:{result:string}}>('SELECT private.arrival_check_complete($1,$2,true,NULL,true,\'ready\',NULL,NULL,$3::timestamptz) result',[COORD,check.id,at]));
}
describe('approved four-step arrival SQL, isolated apply and exact undo', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync('src/lib/__tests__/arrival-four-steps.fixture.sql','utf8'));
    await db.exec(readFileSync('docs/pending/arrival-check/01_arrival_check.sql','utf8'));
    await db.exec(readFileSync('docs/pending/arrival-check/02_arrival_check_fixes.sql','utf8'));
    await db.exec('ALTER TABLE public.breezeway_work_orders ADD COLUMN scheduled_date date, ADD COLUMN finished_at timestamptz;');
    await db.exec(readFileSync('drizzle/migrations/0377_arrival_team_a.sql','utf8'));
    for (const s of snapshots) {
      await db.exec(s.definition+';');
      await db.exec(`REVOKE ALL ON FUNCTION ${s.nspname}.${s.proname}(${s.args}) FROM PUBLIC, anon, authenticated, service_role;`);
      for (const a of s.acl) {const [role] = a.split(':'); if(role && role !== 'postgres') await db.exec(`GRANT EXECUTE ON FUNCTION ${s.nspname}.${s.proname}(${s.args}) TO ${role};`);}
    }
    await db.exec(readFileSync(`${D}/preflight.sql`,'utf8'));
    await db.exec(readFileSync(`${D}/01_four_steps.sql`,'utf8'));
  });
  afterAll(async () => {await db.close();});
  beforeEach(async () => {
    await db.exec(`BEGIN; INSERT INTO public.me VALUES('${COORD}');
      SELECT set_config('resolve.arrival_checks_switch','on',false);
      UPDATE public.feature_flags SET enabled=true WHERE key='arrival_checks';
      INSERT INTO public.app_settings(key,value) VALUES('arrival_checks_start_line','{"at":"2026-11-19T00:00:00Z"}');
      SELECT set_config('resolve.arrival_checks_switch','',false);`);
    await db.query('SELECT public.arrival_ingest_bookings($1::jsonb)',[JSON.stringify([{id:'fixture',property_id:9001,arrival:'2026-11-20',departure:'2026-11-23',status:'active',type:'booking',guest_id:77,guest:{first_name:'Guest'},adults:2,booked_utc:'2026-11-01T00:00:00Z'}])]);
    await db.exec("SELECT private.arrival_checks_run('2026-11-20T12:00:00Z');");
    check = await one('SELECT id,ticket_id FROM public.arrival_checks');
  });
  afterEach(async () => {await db.exec('ROLLBACK;');});
  for (const missing of ['clean','lock','work_orders','details']) {
    it(`refuses completion when ${missing} is the missing fourth step`, async () => {
      for (const key of ['clean','lock','work_orders','details','home']) if(key!==missing) await save(key);
      await expect(complete()).rejects.toThrow('Check all four');
      expect(await one('SELECT status FROM public.arrival_checks')).toEqual({status:'open'});
    });
  }
  it('saves each checkbox immediately and writes history once per changed answer', async () => {
    await save('clean'); await save('clean');
    expect((await one<{steps:Record<string,unknown>}>('SELECT steps FROM public.arrival_checks')).steps['clean']).toBe(true);
    expect(await one("SELECT count(*)::int n FROM public.ticket_activity WHERE event_type='arrival_step_saved'")).toEqual({n:1});
    await save('clean',false);
    expect((await one<{steps:Record<string,unknown>}>('SELECT steps FROM public.arrival_checks')).steps['clean']).toBe(false);
    expect(await one("SELECT count(*)::int n FROM public.ticket_activity WHERE event_type='arrival_step_saved'")).toEqual({n:2});
  });
  it('closes through the canonical action with the true deadline result and one scorecard fact', async () => {
    await allSteps(); const r=await complete(); expect(r.result.result).toBe('on_time');
    expect(await one('SELECT status FROM public.tickets WHERE id=$1',[check.ticket_id])).toEqual({status:'closed'});
    expect(await one("SELECT count(*)::int n FROM public.scorecard_records WHERE kind='arrival_check'")).toEqual({n:1});
    await expect(complete()).rejects.toThrow('already done');
  });
  it('the new four-step wrapper never invents lock connectivity or a past on-time result', async () => {
    await allSteps(); await db.query('SELECT public.complete_arrival_check_steps($1)',[check.id]);
    expect(await one('SELECT lock_connected,result FROM public.arrival_checks')).toEqual({lock_connected:null,result:'missed'});
  });
  it('does not let a coordinator change another coordinator’s owned check', async () => {
    await db.query('UPDATE public.tickets SET assigned_to=$1 WHERE id=$2',[OTHER,check.ticket_id]);
    await expect(save('lock')).rejects.toThrow('Someone else');
  });
  it('anonymous callers cannot save or close', async () => {
    await db.exec('DELETE FROM public.me');
    await expect(save('lock')).rejects.toThrow('Only the operations team');
    await expect(attempted(() => db.query('SELECT public.complete_arrival_check_steps($1)',[check.id]))).rejects.toThrow('Only the operations team');
  });
  it('an older approved clean cannot clear the newest clean’s reminder', async () => {
    await db.query('SELECT public.save_arrival_check_step($1,\'clean\',false,true)',[check.id]);
    await db.exec(`INSERT INTO public.breezeway_work_orders(id,breezeway_task_id,property_id,name,department,status,scheduled_date) VALUES
      ('00000000-0000-4000-8000-000000000501',5010,'${HOME}','Older clean','housekeeping','Finished','2026-11-19'),
      ('00000000-0000-4000-8000-000000000502',5020,'${HOME}','Latest clean','housekeeping','Finished','2026-11-20');
      UPDATE public.breezeway_work_orders SET status='Approved' WHERE breezeway_task_id=5010;`);
    expect(await one('SELECT recheck_flag FROM public.arrival_checks')).toEqual({recheck_flag:true});
    await db.exec("UPDATE public.breezeway_work_orders SET status='Approved' WHERE breezeway_task_id=5020;");
    expect(await one('SELECT recheck_flag FROM public.arrival_checks')).toEqual({recheck_flag:false});
    expect((await one<{steps:Record<string,unknown>}>('SELECT steps FROM public.arrival_checks')).steps['clean']).toBe(false);
  });
  it('the read projection advertises the new completion only after apply', async () => {
    const r = await one<{r:{four_steps_enabled:boolean}}>('SELECT public.arrival_check_for_ticket($1) r',[check.ticket_id]);
    expect(r.r.four_steps_enabled).toBe(true);
  });
  it('undo restores each exact definition and execute grant and retains saved data and history', async () => {
    await save('lock');
    await db.exec(readFileSync(`${D}/undo/01_four_steps.sql`,'utf8'));
    for (const s of snapshots) {
      const r=await one<{definition:string; acl:string[]}>('SELECT pg_get_functiondef(p.oid) definition, array(SELECT coalesce(r.rolname,\'PUBLIC\') || \':\' || a.privilege_type || \':\' || a.is_grantable::text FROM aclexplode(coalesce(p.proacl,acldefault(\'f\',p.proowner))) a LEFT JOIN pg_roles r ON r.oid=a.grantee) acl FROM pg_proc p WHERE p.oid=$1::regprocedure',[`${s.nspname}.${s.proname}(${s.args.split(',').map(a => a.trim().split(' ').slice(1).join(' ')).join(',')})`]);
      expect(r.definition).toBe(s.definition); expect(r.acl.sort()).toEqual([...s.acl].sort());
    }
    expect(await one('SELECT count(*)::int n FROM public.arrival_checks')).toEqual({n:1});
    expect((await one<{steps:Record<string,unknown>}>('SELECT steps FROM public.arrival_checks')).steps['lock']).toBe(true);
    expect(await one("SELECT count(*)::int n FROM public.ticket_activity WHERE event_type='arrival_step_saved'")).toEqual({n:1});
    expect(await one("SELECT to_regprocedure('public.complete_arrival_check_steps(uuid)') present")).toEqual({present:null});
  });
});
