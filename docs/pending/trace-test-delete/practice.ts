import { PGlite } from '@electric-sql/pglite';
import {readFileSync,writeFileSync} from 'node:fs';
const dir='/mnt/documents/.lovable/trace-backup-dec14/';
const schema=JSON.parse(readFileSync(dir+'schema.json','utf8'));
const db=new PGlite();
await db.exec(`CREATE SCHEMA private; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='98bd6696-4018-4965-b645-0471c5ae3925'::uuid AND $2='admin' $$; CREATE FUNCTION public.is_director(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$; CREATE FUNCTION public.is_onboarding_director(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;`);
const enums=new Map<string,string[]>();for(const e of schema.enums){enums.set(e.type,[...(enums.get(e.type)??[]),e.label]);}
for(const [name,labels] of enums)await db.exec(`CREATE TYPE "${name}" AS ENUM (${labels.map(x=>"'"+x.replaceAll("'","''")+"'").join(',')})`);
const tables=new Map<string,any[]>();for(const c of schema.columns)tables.set(c.table,[...(tables.get(c.table)??[]),c]);
for(const [table,cols] of tables) await db.exec(`CREATE TABLE "${table}" (${cols.map(c=>`"${c.name}" ${c.type}${c.name==='id'&&c.type==='uuid'?' DEFAULT gen_random_uuid()':''}`).join(',')})`);
for(const [table,cols] of tables)if(cols.some(c=>c.name==='id'))await db.exec(`ALTER TABLE "${table}" ADD PRIMARY KEY(id)`);
const names=['audit_log','help_tickets','onboarding_project_events','onboarding_projects','onboarding_task_stage_history','onboarding_tasks','properties','staff_notifications','work_items','help_ticket_events'];
for(const table of names){const rows=JSON.parse(readFileSync(dir+table+'.json','utf8'));for(const row of rows)await db.query(`INSERT INTO "${table}" SELECT * FROM jsonb_populate_record(NULL::"${table}",$1::jsonb)`,[JSON.stringify(row)]);}
for(const fk of schema.foreign_keys){if(!fk.definition.match(/REFERENCES (public\.)?(properties|onboarding_projects|onboarding_tasks|work_items)\(/))continue;await db.exec(`ALTER TABLE ${fk.table} ADD CONSTRAINT "${fk.name}" ${fk.definition} NOT VALID`);}
for(const f of schema.functions)await db.exec(f.definition);
await db.exec(`SELECT set_config('request.jwt.claim.sub','98bd6696-4018-4965-b645-0471c5ae3925',false);`);
// Keep the real deletion loop and foreign keys; reproduce the Task-delete row movement in isolation.
await db.exec(`CREATE FUNCTION fixture_task_archive() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN UPDATE work_items SET status='archived' WHERE source_task_id=OLD.id; RETURN OLD; END $$; CREATE TRIGGER fixture_task_archive BEFORE DELETE ON onboarding_tasks FOR EACH ROW EXECUTE FUNCTION fixture_task_archive();`);
await db.exec(readFileSync('/dev-server/docs/pending/trace-test-delete/apply.sql','utf8'));
const rows=(await db.query(`SELECT (SELECT count(*)::int FROM properties WHERE id='ac28468b-02a2-44ef-b167-a9783b73936b') target,(SELECT count(*)::int FROM properties WHERE id='908cc8ce-268b-402c-a2aa-8c7aefb67975') protected,(SELECT property_id FROM help_tickets WHERE id='54e50aec-205b-4b40-8a9f-877127f4e137') help_link,(SELECT count(*)::int FROM onboarding_tasks) tasks,(SELECT count(*)::int FROM work_items) work_items,(SELECT count(*)::int FROM help_ticket_events) help_events`)).rows[0];
if(rows?.target!==0||rows?.protected!==1||rows?.help_link!==null||rows?.tasks!==0||rows?.work_items!==0||rows?.help_events!==1)throw Error(JSON.stringify(rows));
writeFileSync(dir+'practice-result.json',JSON.stringify({checks:rows,limits:'Exact row copy, captured columns and canonical deletion functions, relevant foreign keys. Authorization helpers and Task sync effect isolated; not a full production-trigger clone.'},null,2));
console.log('PASS',rows);await db.close();
