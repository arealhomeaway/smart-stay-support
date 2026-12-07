import { beforeAll,beforeEach,afterAll,describe,expect,it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const dir='docs/pending/operations-immediate-shift-handoff';
const sender='10000000-0000-4000-8000-000000000001',receiver='10000000-0000-4000-8000-000000000002';
const id=(n:number)=>`20000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let db:PGlite;
async function call(items:unknown[],kind='end_of_shift'){
 try{return await db.query("SELECT end_my_shift($1,now(),$2::jsonb,false,false) r",[kind,JSON.stringify(items)]);}
 catch(e){await db.exec('ROLLBACK');throw e;}
}
describe('immediate canonical shift handoff',()=>{
 beforeAll(async()=>{db=new PGlite();await db.exec(`CREATE SCHEMA auth;CREATE SCHEMA private;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
 CREATE FUNCTION private.is_staff(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1 IN ('${sender}'::uuid,'${receiver}'::uuid) $$;
 CREATE TABLE profiles(id uuid,full_name text);INSERT INTO profiles VALUES('${receiver}','Next teammate');
 CREATE TABLE functional_roles(code text,active boolean,current_seat_holder uuid,sort_order int);
 INSERT INTO functional_roles VALUES('po_day',true,'${sender}',1),('po_evening',true,'${receiver}',2);
 CREATE FUNCTION seat_holder_at(text,timestamptz) RETURNS uuid LANGUAGE sql AS $$ SELECT current_seat_holder FROM functional_roles WHERE code=$1 $$;
 CREATE FUNCTION seat_eligible_now(text,timestamptz) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
 CREATE FUNCTION staff_assignable(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
 CREATE FUNCTION coordinator_for(text,timestamptz) RETURNS TABLE(user_id uuid,role_code text,note text) LANGUAGE sql AS $$ SELECT '${receiver}'::uuid,'po_evening','Next on schedule' $$;
 CREATE FUNCTION coordinator_role_label(text) RETURNS text LANGUAGE sql AS $$ SELECT 'Property Coordinator' $$;
 CREATE FUNCTION ticket_display_ref(int,timestamptz) RETURNS text LANGUAGE sql AS $$ SELECT $1::text $$;
 CREATE FUNCTION shift_handoff_defaults(timestamptz) RETURNS TABLE(team text,user_id uuid,role_code text,note text) LANGUAGE sql AS $$ SELECT 'property_operations',nullif(current_setting('test.receiver',true),'')::uuid,'po_evening','Next on schedule' $$;
 CREATE TABLE tickets(id uuid primary key,ref int,created_at timestamptz default now(),archived_at timestamptz,status text,is_demo boolean default false,current_action_owner uuid,assigned_to uuid,record_owner uuid,accountable_owner uuid,guest_comm_owner uuid,handoff_status text,external_source text,external_status text,next_action text,next_action_due_at timestamptz,action_due_at timestamptz,due_at timestamptz,functional_role_code text,title text,priority text,pending_handoff_to uuid,handoff_type text,handoff_note text);
 CREATE TABLE handoffs(id uuid primary key default gen_random_uuid(),ticket_id uuid,from_user uuid,to_user uuid,to_role_code text,handoff_type text,summary text,priority text,actions_completed text,current_status text,next_action text,due_at timestamptz,guest_comm_status text,is_demo boolean,status text default 'pending',responded_at timestamptz,response_reason text,accepted_by uuid,accepted_at timestamptz);
 CREATE TABLE ticket_activity(ticket_id uuid,author_id uuid,kind text,event_type text,body text,from_owner uuid,to_owner uuid,is_demo boolean);
 CREATE TABLE shift_end_records(id uuid default gen_random_uuid(),user_id uuid,kind text,nothing_to_hand_off boolean,ticket_ids uuid[],handoff_ids uuid[],is_demo boolean);
 `);});
 afterAll(async()=>{await db.close();});
 beforeEach(async()=>{await db.exec(`TRUNCATE tickets,handoffs,ticket_activity,shift_end_records;SET test.uid='${sender}';SET test.receiver='${receiver}';`);await db.exec(readFileSync(`${dir}/up.sql`,'utf8'));for(let n=1;n<=2;n++)await db.exec(`INSERT INTO tickets(id,ref,status,current_action_owner,assigned_to,record_owner,accountable_owner,guest_comm_owner,functional_role_code,title,priority,next_action) VALUES('${id(n)}',${n},'open','${sender}','${sender}','${sender}','${sender}','${sender}','po_day','Repair','p2','Check repair');`);});
 it('transfers ownership immediately with no required typing or receiver acceptance',async()=>{
  await call([{ticket_id:id(1),to_user:receiver,immediate:true,note:''}]);
  const r=(await db.query<{assigned_to:string;current_action_owner:string;pending_handoff_to:null;next_action:string}>('SELECT * FROM tickets WHERE ref=1')).rows[0];
  expect(r?.assigned_to).toBe(receiver);expect(r?.current_action_owner).toBe(receiver);expect(r?.pending_handoff_to).toBeNull();expect(r?.next_action).toBe('Check repair');
  const h=(await db.query<{status:string;accepted_by:string}>('SELECT * FROM handoffs')).rows[0];expect(h?.status).toBe('accepted');expect(h?.accepted_by).toBe(sender);
 });
 it('includes each optional note in Hand off all',async()=>{await call([1,2].map(n=>({ticket_id:id(n),to_user:receiver,immediate:true,note:`Update ${n}`})));const a=await db.query<{body:string}>('SELECT body FROM ticket_activity ORDER BY ticket_id');expect(a.rows.map(r=>r.body)).toEqual(['Handed off to Next teammate, next on Team B. Note: Update 1','Handed off to Next teammate, next on Team B. Note: Update 2']);});
 it('rejects a changed scheduled receiver without transferring any row',async()=>{await db.exec("SET test.receiver=''");await expect(call([{ticket_id:id(1),to_user:receiver,immediate:true}])).rejects.toThrow('schedule changed');expect((await db.query<{assigned_to:string}>('SELECT assigned_to FROM tickets WHERE ref=1')).rows[0]?.assigned_to).toBe(sender);});
 it('rolls back the batch when a later ticket is no longer owned',async()=>{await db.exec(`UPDATE tickets SET current_action_owner='${receiver}' WHERE ref=2`);await expect(call([1,2].map(n=>({ticket_id:id(n),to_user:receiver,immediate:true})))).rejects.toThrow('no longer own');expect((await db.query<{assigned_to:string}>('SELECT assigned_to FROM tickets WHERE ref=1')).rows[0]?.assigned_to).toBe(sender);expect((await db.query('SELECT * FROM handoffs')).rows.length).toBe(0);});
 it('retains pending lunch acceptance for old payloads',async()=>{await call([{ticket_id:id(1),to_user:receiver,done:'Checked',next_step:'Continue',due_at:new Date().toISOString()}],'lunch');const r=(await db.query<{assigned_to:string;handoff_status:string}>('SELECT * FROM tickets WHERE ref=1')).rows[0];expect(r?.assigned_to).toBe(sender);expect(r?.handoff_status).toBe('pending');});
 it('undo restores old required-step behavior',async()=>{await db.exec(readFileSync(`${dir}/undo.sql`,'utf8'));await expect(call([{ticket_id:id(1),to_user:receiver,immediate:true,note:''}])).rejects.toThrow('done so far');});
});
