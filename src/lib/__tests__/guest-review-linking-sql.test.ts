import { afterAll,beforeAll,expect,it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
let db:PGlite;
const actor='10000000-0000-4000-8000-000000000001';
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA private;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '${actor}'::uuid$$;
 CREATE FUNCTION public.is_internal_staff(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT coalesce(current_setting('test.staff',true),'true')='true'$$;
 CREATE FUNCTION public.holds_functional_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
 CREATE FUNCTION private.is_synthetic_account() RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
 CREATE TABLE user_roles(user_id uuid,role text);INSERT INTO user_roles VALUES('${actor}','tech');
 CREATE TABLE properties(id uuid PRIMARY KEY,is_demo boolean);
 CREATE TABLE feature_flags(key text,enabled boolean);
 CREATE TABLE guest_feedback(id uuid PRIMARY KEY,property_id uuid,feedback_type text,is_demo boolean,published_date_known boolean,submitted_at timestamptz);
 CREATE TABLE routine_controls(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text,event_key text UNIQUE,guest_feedback_id uuid,property_id uuid,title text,status text,due_at timestamptz,team text,assigned_to uuid,created_by uuid,is_demo boolean,answers jsonb,follow_up_ticket_id uuid,outcome text,completed_by uuid,completed_at timestamptz,guest_name text,findings text,notes text,evidence_urls text[]);
 CREATE TABLE work_types(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,active boolean,category text,bucket text,functional_role_code text,playbook_id uuid,default_priority text,response_minutes int,action_start_minutes int);
 INSERT INTO work_types(name,active) VALUES('Ongoing maintenance',true);
 CREATE TABLE tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text,description text,property_id uuid,work_type_id uuid,category text,bucket text,functional_role_code text,playbook_id uuid,entry_kind text,priority text,suggested_priority text,source_channel text,record_type text,status text,reported_at timestamptz,acknowledged_at timestamptz,due_on date,created_by uuid,record_owner uuid,accountable_owner uuid,assigned_to uuid,current_action_owner uuid,assignment_source text,linked_feedback_id uuid,is_demo boolean,archived_at timestamptz,created_at timestamptz DEFAULT now(),response_due_at timestamptz,action_due_at timestamptz,due_at timestamptz,guest_name text,guest_in_residence boolean);
 CREATE UNIQUE INDEX feedback_once ON tickets(linked_feedback_id,entry_kind) WHERE archived_at IS NULL;
 CREATE TABLE ticket_activity(ticket_id uuid,author_id uuid,kind text,event_type text,body text,internal boolean,is_demo boolean);
 CREATE TABLE audit_log(actor_id uuid,actor_label text,action text,entity_type text,entity_label text,reason text,after_value jsonb);`);
 await db.exec(readFileSync('docs/pending/guest-review-ticket-linking/apply.sql','utf8'));
});
afterAll(async()=>{await db.close()});
async function seed(){const id=crypto.randomUUID(),home=crypto.randomUUID();await db.query(`INSERT INTO guest_feedback VALUES($1,$2,'external_review',true,true,now())`,[id,home]);return{id,home}}
async function save(id:string,operation:string,extra:Record<string,unknown>={}){return(await db.query<{r:{routine_id:string,ticket_id:string|null,already_saved:boolean}}>('SELECT record_routine_check($1) r',[{kind:'guest_review',feedback_id:id,operation,...extra}])).rows[0]?.r}
it('milestones persist independently and both are required for closure',async()=>{
 const {id}=await seed();await save(id,'guest_review_step',{field:'responded',value:true});
 await expect(save(id,'guest_review_close')).rejects.toThrow('Respond and handle maintenance');
 await save(id,'guest_review_step',{field:'no_maintenance',value:true});await save(id,'guest_review_close');
 expect((await db.query<{status:string}>(`SELECT status FROM routine_controls WHERE guest_feedback_id=$1`,[id])).rows[0]?.status).toBe('completed');
});
it('ticket creation links both ways once, retains creator ownership and does not close the review',async()=>{
 const {id,home}=await seed();const first=await save(id,'guest_review_ticket',{property_id:home,description:'Broken lamp (from guest review)'});
 const replay=await save(id,'guest_review_ticket',{property_id:home,description:'Broken lamp (from guest review)'});
 expect(first?.ticket_id).toBe(replay?.ticket_id);expect(replay?.already_saved).toBe(true);
 expect((await db.query(`SELECT linked_feedback_id,assigned_to,priority FROM tickets WHERE id=$1`,[first?.ticket_id])).rows[0]).toMatchObject({linked_feedback_id:id,assigned_to:actor,priority:'p2'});
 expect((await db.query(`SELECT status,follow_up_ticket_id FROM routine_controls WHERE guest_feedback_id=$1`,[id])).rows[0]).toMatchObject({status:'in_progress',follow_up_ticket_id:first?.ticket_id});
 expect((await db.query(`SELECT body FROM ticket_activity WHERE ticket_id=$1`,[first?.ticket_id])).rows).toEqual([{body:'Created from a guest review.'}]);
});
it('a mismatched home refuses the whole transaction',async()=>{
 const {id}=await seed();await expect(save(id,'guest_review_ticket',{property_id:crypto.randomUUID(),description:'Broken lamp'})).rejects.toThrow('review home');
 expect((await db.query(`SELECT id FROM routine_controls WHERE guest_feedback_id=$1`,[id])).rows).toHaveLength(0);
});
it('history failure rolls back Ticket and review creation and permits a clean retry',async()=>{
 const {id,home}=await seed();await db.exec(`CREATE FUNCTION fail_history() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'History failed';END$$;CREATE TRIGGER fail_history BEFORE INSERT ON ticket_activity FOR EACH ROW EXECUTE FUNCTION fail_history();`);
 try{await expect(save(id,'guest_review_ticket',{property_id:home,description:'Broken lamp'})).rejects.toThrow('History failed');}finally{await db.exec('DROP TRIGGER fail_history ON ticket_activity;DROP FUNCTION fail_history();')}
 expect((await db.query('SELECT id FROM tickets WHERE linked_feedback_id=$1',[id])).rows).toHaveLength(0);
 expect((await save(id,'guest_review_ticket',{property_id:home,description:'Broken lamp'}))?.ticket_id).toBeTruthy();
});
it('direct incomplete closure is refused and non-Operations callers cannot save',async()=>{
 const {id}=await seed();await save(id,'guest_review_step',{field:'responded',value:true});
 await expect(db.query(`UPDATE routine_controls SET status='completed' WHERE guest_feedback_id=$1`,[id])).rejects.toThrow('Respond and handle maintenance');
 await db.exec(`SELECT set_config('test.staff','false',false)`);try{await expect(save(id,'guest_review_step',{field:'responded',value:true})).rejects.toThrow('Only the Operations team');}finally{await db.exec(`SELECT set_config('test.staff','true',false)`)}
});
