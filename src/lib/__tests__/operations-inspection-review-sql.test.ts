import { beforeAll,afterAll,describe,it,expect } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
let db:PGlite;
const dir='docs/pending/operations-inspection-reviews';
const prop='10000000-0000-4000-8000-000000000001';
describe('inspection canonical bridge review',()=>{
 beforeAll(async()=>{db=new PGlite();await db.exec(`CREATE SCHEMA private;
 CREATE TABLE feature_flags(key text,enabled boolean);INSERT INTO feature_flags VALUES('breezeway_bridge',true);
 CREATE TABLE properties(id uuid,name text,nickname text,is_demo boolean,breezeway_mapping_state text);INSERT INTO properties VALUES('${prop}','Home',NULL,false,'verified');
 CREATE FUNCTION private.breezeway_bridge_start_line() RETURNS timestamptz LANGUAGE sql AS $$ SELECT '2026-11-16T00:00:00Z'::timestamptz $$;
 CREATE FUNCTION private.breezeway_bridge_skip_reason(boolean,timestamptz,timestamptz,uuid,text) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN NOT $1 THEN 'off' WHEN $3<$2 THEN 'before' WHEN $4 IS NULL OR $5<>'verified' THEN 'not verified' END $$;
 CREATE FUNCTION private.breezeway_is_new_house(text,jsonb,text,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $3 LIKE '%New House%' $$;
 CREATE TABLE breezeway_work_orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),breezeway_task_id bigint,property_id uuid,breezeway_home_id text,department text,stage text,status text,reported_issue boolean,finished_at timestamptz,breezeway_updated_at timestamptz,breezeway_created_at timestamptz,created_at timestamptz DEFAULT now(),report_url text,linked_ticket_id uuid,name text,description text,priority text,tags jsonb,bridge_keep boolean);
 CREATE TABLE tickets(id uuid DEFAULT gen_random_uuid(),record_type text,title text,description text,property_id uuid,priority text,suggested_priority text,status text,source_channel text,initiator_type text,external_source text,external_id text,external_url text,external_synced_at timestamptz,breezeway_task_id bigint,reported_at timestamptz,department_code text,is_demo boolean,response_due_at timestamptz,action_due_at timestamptz);
 CREATE UNIQUE INDEX source_once ON tickets(external_source,external_id) WHERE external_source IS NOT NULL AND external_id IS NOT NULL;
 CREATE TABLE routine_controls(id uuid DEFAULT gen_random_uuid(),kind text,event_key text,property_id uuid,title text,status text,team text,due_at timestamptz,is_demo boolean,UNIQUE(kind,event_key));
 CREATE TABLE breezeway_bridge_records(breezeway_task_id bigint,work_order_id uuid,breezeway_home_id text,property_id uuid,kind text,outcome text,reason text,ticket_id uuid,routine_id uuid);
 CREATE TABLE integration_events(system text,direction text,operation text,status text,external_id text,error_message text);
 `);await db.exec(readFileSync(`${dir}/up.sql`,'utf8'));await db.exec('CREATE TRIGGER bridge AFTER INSERT OR UPDATE ON breezeway_work_orders FOR EACH ROW EXECUTE FUNCTION private.breezeway_bridge_apply();');});
 afterAll(async()=>{await db.close();});
 it('creates one inspection review from a post-start finish and retains 24-hour due',async()=>{
 await db.exec(`INSERT INTO breezeway_work_orders(breezeway_task_id,property_id,breezeway_home_id,department,status,stage,finished_at,breezeway_updated_at,name) VALUES(123,'${prop}','1','inspection','Finished','finished','2026-12-07T18:00Z','2026-12-07T18:00Z','Home inspection');`);
 const r=(await db.query<{kind:string;due_at:Date}>('SELECT * FROM routine_controls')).rows[0];expect(r?.kind).toBe('maintenance_review');expect(r?.due_at.toISOString()).toBe('2026-12-08T18:00:00.000Z');
 await db.exec('UPDATE breezeway_work_orders SET name=name WHERE breezeway_task_id=123');expect((await db.query('SELECT * FROM routine_controls')).rows.length).toBe(1);
 });
 it('skips historical inspection work and an off bridge',async()=>{
 await db.exec(`INSERT INTO breezeway_work_orders(breezeway_task_id,property_id,breezeway_home_id,department,status,finished_at,breezeway_updated_at) VALUES(124,'${prop}','1','inspection','Finished','2026-11-01T18:00Z','2026-11-01T18:00Z');UPDATE feature_flags SET enabled=false;INSERT INTO breezeway_work_orders(breezeway_task_id,property_id,department,status,finished_at,breezeway_updated_at) VALUES(125,'${prop}','inspection','Finished','2026-12-07T18:00Z','2026-12-07T18:00Z');`);
 expect((await db.query('SELECT * FROM routine_controls')).rows.length).toBe(1);
 });
 it('undo leaves inspection mirrors without creating new reviews',async()=>{await db.exec(readFileSync(`${dir}/undo.sql`,'utf8'));await db.exec(`UPDATE feature_flags SET enabled=true;INSERT INTO breezeway_work_orders(breezeway_task_id,property_id,department,status,finished_at,breezeway_updated_at) VALUES(126,'${prop}','inspection','Finished','2026-12-07T18:00Z','2026-12-07T18:00Z');`);expect((await db.query('SELECT * FROM routine_controls')).rows.length).toBe(1);});
});
