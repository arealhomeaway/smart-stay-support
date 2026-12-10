import { afterAll, beforeAll, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { createFakeIntakeDb, installFakeMailbox } from './fakeIntakeDb';
import { processMessage } from '../mailbox.server';
import { DIRECT_BOOKING_TAG, CREATED_TAG } from '../mail-categories';

let db: PGlite;
beforeAll(async () => {
 db = new PGlite();
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT coalesce(nullif(current_setting('test.role',true),''),'service_role')$$;
 CREATE TYPE lead_source AS ENUM('email','insurance','relocation','corporate','direct','referral','realtor','website','phone','social','other');
 CREATE TYPE lead_stage AS ENUM('new','engaged','converted','lost');
 CREATE TABLE leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contact_name text,email text,phone text,company text,preferred_channel text,assigned_to uuid,source lead_source,source_detail jsonb,stage lead_stage,requirements text,notes text,is_demo boolean NOT NULL DEFAULT false,kind text,subject text,portal_link text,created_at timestamptz DEFAULT now());
 CREATE TABLE lead_activity(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),lead_id uuid REFERENCES leads(id),channel text,outcome text,note text,to_stage lead_stage,occurred_at timestamptz);
 CREATE TABLE audit_log(actor_id uuid,actor_label text,action text,entity_type text,entity_label text,reason text,after_value jsonb);
 `);
 await db.exec(readFileSync('docs/pending/outlook-conversation-dedupe/apply.sql','utf8'));
});
afterAll(async () => { await db.close(); });
const input = (msg: string, conv: string | null = msg, extra: Record<string, unknown> = {}) => ({
 row: { contact_name: 'Practice guest', source: 'email', kind: 'direct_booking',
 source_detail: { origin:'outlook', mailbox:'ops@example.com', message_id:msg, internet_message_id:`<${msg}>`, conversation_id:conv }, ...extra }, note:'Practice email',
});
const save = async (value: ReturnType<typeof input>) => {
 const row = (await db.query<{r:{leadId:string;created:boolean;contactName:string;source:string}}>('SELECT ingest_outlook_lead($1) r',[value])).rows[0];
 if (!row) throw Error('No receipt'); return row.r;
};
it('two different messages arriving together in one conversation create exactly one request and preserve both emails',async()=>{
 const [a,b]=await Promise.all([save(input('parallel-first','shared')),save(input('parallel-reply','shared'))]);
 expect(a.leadId).toBe(b.leadId); expect([a.created,b.created].filter(Boolean)).toHaveLength(1);
 expect((await db.query('SELECT 1 FROM lead_activity WHERE lead_id=$1',[a.leadId])).rows).toHaveLength(2);
 expect((await db.query('SELECT 1 FROM outlook_lead_receipts WHERE lead_id=$1',[a.leadId])).rows).toHaveLength(2);
});
it('a replay after a lost response and a moved Graph message do not duplicate the request or email history',async()=>{
 const original=input('before-move','move-thread'); const a=await save(original);
 expect((await save(original)).created).toBe(false);
 const moved=input('after-move','move-thread'); moved.row.source_detail.internet_message_id='<before-move>';
 expect((await save(moved)).leadId).toBe(a.leadId);
 expect((await db.query('SELECT 1 FROM lead_activity WHERE lead_id=$1',[a.leadId])).rows).toHaveLength(1);
});
it('an existing pre-package conversation is reused without changing stage or ownership',async()=>{
 const old='10000000-0000-4000-8000-000000000001';
 await db.query(`INSERT INTO leads(id,contact_name,source,source_detail,stage,is_demo,kind) VALUES($1,'Existing guest','email',$2,'engaged',false,'direct_booking')`,[old,input('old','existing').row.source_detail]);
 const receipt=await save(input('new-reply','existing')); expect(receipt).toEqual({leadId:old,created:false,contactName:'Existing guest',source:'email'});
 expect((await db.query<{stage:string}>('SELECT stage FROM leads WHERE id=$1',[old])).rows[0]?.stage).toBe('engaged');
});
it('without a conversation ID only identical message identity is deduplicated',async()=>{
 const a=await save(input('no-thread-a',null)); const b=await save(input('no-thread-b',null));
 expect(a.leadId).not.toBe(b.leadId); expect((await save(input('no-thread-a',null))).leadId).toBe(a.leadId);
});
it('demo mode, mailbox and request kind do not accidentally reuse each other',async()=>{
 const a=await save(input('scope-a','scope')); const b=await save(input('scope-b','scope',{is_demo:true}));
 const c=input('scope-c','scope'); c.row.source_detail.mailbox='other@example.com';
 expect((await save(c)).leadId).not.toBe(a.leadId); expect(b.leadId).not.toBe(a.leadId);
 expect((await save(input('scope-d','scope',{kind:null}))).leadId).not.toBe(a.leadId);
});
it('failed email history rolls back record creation and the receipt, allowing a clean retry',async()=>{
 await db.exec(`CREATE FUNCTION fail_history() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'Practice history failure'; END$$;
 CREATE TRIGGER fail_history BEFORE INSERT ON lead_activity FOR EACH ROW EXECUTE FUNCTION fail_history();`);
 try { await expect(save(input('history-failure'))).rejects.toThrow('Practice history failure'); }
 finally { await db.exec('DROP TRIGGER fail_history ON lead_activity; DROP FUNCTION fail_history()'); }
 expect((await db.query(`SELECT 1 FROM leads WHERE source_detail->>'message_id'='history-failure'`)).rows).toHaveLength(0);
 expect((await save(input('history-failure'))).created).toBe(true);
});
it('authenticated callers cannot invoke the service-only intake and undo retains every receipt',async()=>{
 await db.exec(`SELECT set_config('test.role','authenticated',false)`);
 await expect(save(input('forbidden'))).rejects.toThrow('only on the server');
 await db.exec(`SELECT set_config('test.role','service_role',false)`);
 const before=(await db.query('SELECT 1 FROM outlook_lead_receipts')).rows.length;
 await db.exec(readFileSync('docs/pending/outlook-conversation-dedupe/undo.sql','utf8'));
 expect((await db.query('SELECT 1 FROM outlook_lead_receipts')).rows).toHaveLength(before);
 expect((await db.query<{allowed:boolean}>(`SELECT has_function_privilege('service_role','ingest_outlook_lead(jsonb)','EXECUTE') allowed`)).rows[0]?.allowed).toBe(false);
});
it('the real mailbox flow settles the second email as linked and changes its Outlook category once',async()=>{
 const fake=createFakeIntakeDb(); fake.setSwitch(true,'2026-11-16T14:00:00Z');
 const message=(id:string)=>({id,internetMessageId:`<${id}>`,conversationId:'same-thread',subject:'Housing request',receivedDateTime:'2026-11-16T14:05:00Z',categories:[DIRECT_BOOKING_TAG],from:{emailAddress:{name:'Practice guest',address:'guest@example.com'}},body:{content:'Need housing',contentType:'text'}});
 const mailbox=installFakeMailbox([message('first'),message('reply')]);
 try {
  const results=await Promise.all([processMessage(fake.db,message('first')),processMessage(fake.db,message('reply'))]);
  expect(results.filter((r)=>r.outcome==='lead')).toHaveLength(1); expect(fake.rows('leads')).toHaveLength(1);
  expect(fake.rows('integration_events').filter((r)=>r['status']==='linked').map((r)=>r['external_id']).sort()).toEqual(['<reply>','reply']);
  expect(mailbox.graphCalls().filter((r)=>r.method==='PATCH').every((r)=>(r.body as {categories:string[]}).categories.includes(CREATED_TAG))).toBe(true);
 } finally { mailbox.restore(); }
});