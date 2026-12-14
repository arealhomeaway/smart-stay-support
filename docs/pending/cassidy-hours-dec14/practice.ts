import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

const db = new PGlite();
const apply = await readFile(new URL('./apply.sql', import.meta.url), 'utf8');

await db.exec(`
CREATE TABLE public.owner_programs(id uuid PRIMARY KEY,owner_user_id uuid,owner_record_id uuid,status text,is_demo boolean,last_owner_activity_at timestamptz,pace_emails_held_until timestamptz);
CREATE TABLE public.properties(id uuid PRIMARY KEY,owner_record_id uuid,archived_at timestamptz,is_demo boolean);
CREATE TABLE public.owner_program_properties(program_id uuid,property_id uuid,inclusion_status text,archived_at timestamptz,is_demo boolean,last_owner_activity_at timestamptz);
CREATE TABLE public.owner_time_entries(
 id uuid PRIMARY KEY,program_id uuid NOT NULL,review_id uuid,owner_user_id uuid NOT NULL,phase text NOT NULL,entry_date date NOT NULL,
 minutes integer NOT NULL,activity text NOT NULL,materials_reviewed text,output text,attested boolean NOT NULL DEFAULT false,
 amends_entry_id uuid,created_at timestamptz NOT NULL DEFAULT now(),ticket_id uuid,activity_category text,decision_outcome text,comments text,
 attachment_path text,correction_reason text,review_status text NOT NULL DEFAULT 'submitted',reviewed_by uuid,reviewed_at timestamptz,
 review_note text,flagged boolean NOT NULL DEFAULT false,is_demo boolean NOT NULL DEFAULT false,owner_update_revision integer,
 attachment_paths jsonb NOT NULL DEFAULT '[]'::jsonb,archived_at timestamptz,archived_by uuid,archive_reason text
);
CREATE TABLE public.owner_time_entry_properties(entry_id uuid,property_id uuid,created_at timestamptz DEFAULT now());
CREATE TABLE public.owner_program_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid,entry_id uuid,kind text,summary text,actor_id uuid,actor_label text,previous_value text,new_value text,reason text,detail jsonb,created_at timestamptz DEFAULT now());
CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid,actor_label text,action text,entity_type text,entity_id uuid,entity_label text,reason text,before_value jsonb,after_value jsonb,created_at timestamptz DEFAULT now());
CREATE TABLE public.owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid,created_at timestamptz DEFAULT now());
CREATE TABLE public.email_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entity_id uuid);
CREATE FUNCTION public.practice_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
CREATE TRIGGER owner_time_write_guard BEFORE INSERT OR UPDATE ON public.owner_time_entries FOR EACH ROW EXECUTE FUNCTION public.practice_guard();
CREATE TRIGGER owner_time_event_write_guard BEFORE INSERT ON public.owner_program_events FOR EACH ROW EXECUTE FUNCTION public.practice_guard();
CREATE FUNCTION public.practice_pace_hold() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 UPDATE public.owner_programs SET pace_emails_held_until=now()+interval '7 days' WHERE id=NEW.program_id; RETURN NULL;
END $$;
CREATE TRIGGER owner_time_correction_pace_hold AFTER INSERT OR UPDATE OF amends_entry_id,correction_reason ON public.owner_time_entries FOR EACH ROW EXECUTE FUNCTION public.practice_pace_hold();
INSERT INTO public.owner_programs VALUES('9fdad6ba-a752-458f-9ac6-b7a33193607c','d482ef9c-e23c-44b9-b9fa-e06c274aa8c9','0595cd54-013a-4f98-adfc-18f99f5ef426','active',false,NULL,NULL);
INSERT INTO public.properties VALUES('cef6cc5e-9c71-4110-9261-6165c75d1adc','0595cd54-013a-4f98-adfc-18f99f5ef426',NULL,false);
INSERT INTO public.owner_program_properties VALUES('9fdad6ba-a752-458f-9ac6-b7a33193607c','cef6cc5e-9c71-4110-9261-6165c75d1adc','included',NULL,false,NULL);
`);

const entries = [
 ['c77b66f7-2758-4a78-92de-d028377884b1','2026-12-02',120,'Other work',null],
 ['c3b6a375-d73a-4979-90bc-121d4ce88dbd','2026-12-01',60,'Cassidy reviewed the mood board design, researched the general pricing of the furniture to be installed, and then approved the mood board with the property manager.',null],
 ['d1c5cd1e-5722-4ac8-8993-543ec761a36e','2026-12-01',20,'I reviewed the estimate, signed the estimate, and then discussed with Niko that we would need to put together a list of our own subcontractors and maintenance personnel to have on hand.',null],
 ['95efa191-8b43-4714-a4dc-7bb65c4ad2d2','2026-12-02',30,'Other work',null],
 ['a219e6ce-4f66-4f0e-9137-d4e328c25f5d','2026-12-03',60,'Other work',null],
 ['021bbbeb-b43c-4675-94c2-550c4d860bbf','2026-12-05',300,'Other work',null],
 ['9cbf8afd-64a6-4e3a-889a-2f99d54fd700','2026-12-05',90,'Other work',null],
 ['031e45be-5b23-48bc-9464-04e1d6fec212','2026-12-05',90,'Other work','9cbf8afd-64a6-4e3a-889a-2f99d54fd700'],
 ['49fa8877-5cdd-43a7-97bd-39f224102040','2026-12-02',30,'Other work','95efa191-8b43-4714-a4dc-7bb65c4ad2d2'],
 ['97b80de3-7c21-4f47-b40c-fa1408c5f12b','2026-12-01',60,'Niko reviewed the mood board design, researched the general pricing of the furniture to be installed, and then approved the mood board with the property manager.','c3b6a375-d73a-4979-90bc-121d4ce88dbd'],
 ['911f0308-00f2-4aef-8ec9-16576d3b2f85','2026-12-05',90,'Other work','031e45be-5b23-48bc-9464-04e1d6fec212'],
 ['6873147c-d111-4a29-ae97-3e33f176e61b','2026-12-01',60,'Niko reviewed the floor plan and furniture plan in the adobe sheet. Additionally, he is researching items that should go in the house for a remote work station.','97b80de3-7c21-4f47-b40c-fa1408c5f12b'],
 ['eba50c39-7639-4a17-bf6b-30c8a912123b','2026-12-05',60,'Niko reviewed the floor plan and furniture plan in the adobe sheet. Additionally, he is researching items that should go in the house for a remote work station..',null],
] as const;

for (const [id,date,minutes,activity,amends] of entries) {
 await db.query(`INSERT INTO public.owner_time_entries(id,program_id,owner_user_id,phase,entry_date,minutes,activity,amends_entry_id,attested)
  VALUES($1,'9fdad6ba-a752-458f-9ac6-b7a33193607c','d482ef9c-e23c-44b9-b9fa-e06c274aa8c9','ongoing',$2,$3,$4,$5,true)`, [id,date,minutes,activity,amends]);
 await db.query(`INSERT INTO public.owner_time_entry_properties(entry_id,property_id) VALUES($1,'cef6cc5e-9c71-4110-9261-6165c75d1adc')`,[id]);
}

await db.exec(apply);
const result = await db.query<{counted:number;minutes:number;stored:number;events:number;audits:number;notices:number;emails:number}>(`
WITH all_entries AS (SELECT * FROM public.owner_time_entries), current_entries AS (
 SELECT e.* FROM all_entries e WHERE e.archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM all_entries n WHERE n.amends_entry_id=e.id AND n.archived_at IS NULL))
SELECT (SELECT count(*)::int FROM current_entries) counted,(SELECT sum(minutes)::int FROM current_entries) minutes,
 (SELECT count(*)::int FROM all_entries) stored,(SELECT count(*)::int FROM public.owner_program_events) events,
 (SELECT count(*)::int FROM public.audit_log) audits,(SELECT count(*)::int FROM public.owner_notifications) notices,
 (SELECT count(*)::int FROM public.email_log) emails`);
const row = result.rows[0];
if (!row || row.counted!==16 || row.minutes!==1015 || row.stored!==23 || row.events!==10 || row.audits!==12 || row.notices!==0 || row.emails!==0) {
 throw new Error(`Practice readback failed: ${JSON.stringify(row)}`);
}
let repeatRefused = false;
try { await db.exec(apply); } catch (error) { repeatRefused = String(error).includes('STOP:'); }
if (!repeatRefused) throw new Error('Second apply was not refused');
console.log(JSON.stringify({practice:'passed',...row,repeatRefused}));
await db.close();
