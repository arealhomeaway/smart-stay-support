import { describe,expect,it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const dir='docs/pending/operations-november-backlog';
const captured=JSON.parse(readFileSync(`${dir}/captured-tickets.json`,'utf8')) as Array<Record<string,string|null|number>>;
const actor='10000000-0000-4000-8000-000000000001';
async function setup(){
 const db=new PGlite();
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE TABLE tickets(id uuid primary key,ref int,status text,external_status text,external_source text default 'notion',import_hold text,updated_at timestamptz,assigned_to uuid,current_action_owner uuid,archived_at timestamptz,archived_by uuid,archive_reason text,is_demo boolean default false);
 CREATE TABLE ticket_activity(ticket_id uuid,author_id uuid,kind text,event_type text,body text,internal boolean,is_demo boolean);
 CREATE TABLE audit_log(actor_id uuid,action text,entity_type text,after_value jsonb);
 CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${actor}'::uuid AND $2='admin' $$;
 SET resolve.approved_actor='${actor}';`);
 for(const r of captured) await db.query('INSERT INTO tickets(id,ref,status,external_status,import_hold,updated_at,assigned_to,current_action_owner) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[r['id'],r['ref'],r['status'],r['external_status'],r['import_hold'],r['updated_at'],r['assigned_to'],r['current_action_owner']]);
 await db.exec(`INSERT INTO tickets(id,ref,status,external_status,updated_at) VALUES ('20000000-0000-4000-8000-000000000001',9001,'in_progress','reopened_in_resolve',now()),('20000000-0000-4000-8000-000000000002',9002,'closed','Done',now());`);
 return db;
}
describe('November exact archive package',()=>{
 it('archives 674 untouched imports, not restarted work or closed history; undo keeps history',async()=>{
  const db=await setup();try{
   const before=await db.query('SELECT id,status,assigned_to,current_action_owner,external_status FROM tickets ORDER BY id');
   await db.exec(readFileSync(`${dir}/up.sql`,'utf8'));
   const count=await db.query<{n:number}>('SELECT count(*)::int n FROM tickets WHERE archived_at IS NOT NULL');expect(count.rows[0]?.n).toBe(674);
   const after=await db.query('SELECT id,status,assigned_to,current_action_owner,external_status FROM tickets ORDER BY id');expect(after.rows).toEqual(before.rows);
   await db.exec(readFileSync(`${dir}/undo.sql`,'utf8'));
   expect((await db.query<{n:number}>('SELECT count(*)::int n FROM tickets WHERE archived_at IS NOT NULL')).rows[0]?.n).toBe(0);
   expect((await db.query<{n:number}>('SELECT count(*)::int n FROM ticket_activity')).rows[0]?.n).toBe(1348);
  }finally{await db.close();}
 },20000);
 it('stops the entire archive on drift',async()=>{const db=await setup();try{
  await db.query('UPDATE tickets SET status=$1 WHERE id=$2',['waiting',captured[0]?.['id']]);
  await expect(db.exec(readFileSync(`${dir}/up.sql`,'utf8'))).rejects.toThrow('Backlog changed');await db.exec('ROLLBACK');
  expect((await db.query<{n:number}>('SELECT count(*)::int n FROM tickets WHERE archived_at IS NOT NULL')).rows[0]?.n).toBe(0);
 }finally{await db.close();}},20000);
});
