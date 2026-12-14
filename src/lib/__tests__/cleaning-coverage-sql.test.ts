import { expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
it('vacancy reviews have no fictional stay; saved matches wake the gated creator; undo retains reviews',async()=>{
const db=new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.user_id',true),'')::uuid $$;
CREATE FUNCTION public.has_role(_id uuid,_role text) RETURNS boolean LANGUAGE sql AS $$ SELECT _id='98bd6696-4018-4965-b645-0471c5ae3925'::uuid AND _role='admin' $$;
CREATE TABLE app_settings(key text PRIMARY KEY,value jsonb);
CREATE TABLE audit_log(actor_id uuid,action text,entity_type text,entity_label text,after_value jsonb);
CREATE TABLE properties(id uuid PRIMARY KEY,is_demo boolean);
CREATE TABLE breezeway_work_orders(id uuid PRIMARY KEY,property_id uuid,department text,status text,reservation_snapshot jsonb,finished_at timestamptz,breezeway_updated_at timestamptz,breezeway_task_id text,name text,assignees jsonb,photo_count int);
CREATE TABLE departure_clean_matches(breezeway_work_order_id uuid,state text,reservation jsonb,ownerrez_booking_id text,checkout_date date);
CREATE TABLE departure_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid,breezeway_work_order_id uuid,breezeway_task_id text,event_key text UNIQUE,guest_name text,stay_arrival date,stay_departure date,ownerrez_booking_id text,reservation_code text,booking_source text,deposit_payer text,deposit_amount numeric,clean_name text,clean_completed_at timestamptz,clean_completed_exact boolean,cleaner_name text,clean_photo_count int,is_demo boolean);
CREATE TABLE cleaning_reviews(departure_review_id uuid,property_id uuid,breezeway_task_id text,ownerrez_booking_id text,reservation_code text,cleaner_name text,is_demo boolean);
CREATE TABLE departure_review_events(departure_review_id uuid,property_id uuid,event_type text,summary text);
`);

await db.exec(`CREATE SCHEMA private; ALTER TABLE audit_log ADD COLUMN actor_label text,ADD COLUMN reason text;`);
await db.exec(readFileSync('docs/pending/cleaning-coverage/apply.sql','utf8'));
await db.exec(`INSERT INTO properties VALUES(md5('real')::uuid,false),(md5('demo')::uuid,true);`);
async function clean(label:string, demo:boolean, name:string) {
 await db.query(`INSERT INTO breezeway_work_orders(id,property_id,department,status,finished_at,breezeway_updated_at,breezeway_task_id,name,assignees,photo_count) VALUES(md5($1)::uuid,md5($2)::uuid,'housekeeping','Finished',now(),now(),$1,$3,'[]',0)`,[label,demo?'demo':'real',name]);
 return (await db.query<{id:string|null}>(`SELECT create_departure_review_from_clean(md5($1)::uuid) id`,[label])).rows[0]?.id;
}
expect(await clean('off',false,'ARHA Vacancy Cleaning')).toBeNull();
expect(typeof await clean('vacancy',true,'ARHA Vacancy Cleaning')).toBe('string');
expect(await clean('unmatched',true,'ARHA Departure Clean (Updated)')).toBeNull();
await db.exec(`INSERT INTO departure_clean_matches VALUES(md5('unmatched')::uuid,'matched','{}','stay',current_date-1);`);
expect((await db.query<{n:number}>(`SELECT count(*)::int n FROM departure_reviews`)).rows[0]?.n).toBe(2);
expect((await db.query(`SELECT guest_name,stay_arrival,stay_departure,ownerrez_booking_id FROM departure_reviews WHERE breezeway_task_id='vacancy'`)).rows[0]).toEqual({guest_name:null,stay_arrival:null,stay_departure:null,ownerrez_booking_id:null});
await db.exec(`UPDATE departure_clean_matches SET state='matched' WHERE breezeway_work_order_id=md5('unmatched')::uuid; SELECT create_departure_review_from_clean(md5('vacancy')::uuid);`);
expect((await db.query<{n:number}>(`SELECT count(*)::int n FROM departure_reviews`)).rows[0]?.n).toBe(2);
await db.exec(`INSERT INTO app_settings VALUES('departure_review_live_homes',jsonb_build_object('enabled',true,'started_at',now()));`);
expect(typeof await clean('live',false,'ARHA Vacancy Cleaning')).toBe('string');
await db.exec(`INSERT INTO breezeway_work_orders(id,property_id,department,status,finished_at,breezeway_task_id,name) VALUES(md5('old')::uuid,md5('real')::uuid,'housekeeping','Finished',now()-interval '1 day','old','ARHA Vacancy Cleaning');`);
expect((await db.query<{id:string|null}>(`SELECT create_departure_review_from_clean(md5('old')::uuid) id`)).rows[0]?.id).toBeNull();
await db.exec(readFileSync('docs/pending/cleaning-coverage/undo.sql','utf8'));
expect((await db.query<{n:number}>(`SELECT count(*)::int n FROM departure_reviews`)).rows[0]?.n).toBe(3);
await db.close();
});
