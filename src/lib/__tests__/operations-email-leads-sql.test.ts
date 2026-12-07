import { describe,it,expect } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
it('email lead contact saves one history and exactly 48-hour follow-up; refuses Direct Bookings',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE SCHEMA auth;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE TYPE lead_stage AS ENUM('new','first_contact','converted','lost');
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '10000000-0000-4000-8000-000000000001'::uuid $$;
 CREATE FUNCTION is_internal_staff(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
 CREATE TABLE leads(id uuid PRIMARY KEY,kind text,stage lead_stage,source text,source_detail jsonb,quote_sent_at timestamptz,last_contact_at timestamptz,last_follow_up_at timestamptz,follow_up_due_at timestamptz,next_follow_up_on date);
 CREATE TABLE lead_activity(lead_id uuid,actor_id uuid,channel text,outcome text,note text);
 INSERT INTO leads(id,kind,stage,source) VALUES('20000000-0000-4000-8000-000000000001',NULL,'new','email'),('20000000-0000-4000-8000-000000000002','direct_booking','new','email');`);
 await db.exec(readFileSync('docs/pending/operations-email-leads/up.sql','utf8'));
 await db.exec("SELECT record_operations_lead_contact('20000000-0000-4000-8000-000000000001','options')");
 const r=(await db.query<{hours:number;stage:string}>("SELECT extract(epoch FROM follow_up_due_at-last_contact_at)/3600 hours,stage FROM leads WHERE kind IS NULL")).rows[0];expect(Number(r?.hours)).toBe(48);expect(r?.stage).toBe('first_contact');
 expect((await db.query('SELECT * FROM lead_activity')).rows.length).toBe(1);
 await db.exec("SELECT record_operations_lead_contact('20000000-0000-4000-8000-000000000001','follow_up')");
 expect((await db.query('SELECT * FROM lead_activity')).rows.length).toBe(2);
 await expect(db.exec("SELECT record_operations_lead_contact('20000000-0000-4000-8000-000000000002','options')")).rejects.toThrow('no longer open');
 }finally{await db.close();}
});
