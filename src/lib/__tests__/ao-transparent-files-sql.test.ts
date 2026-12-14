import { expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
it('transparent files share existing and future uploads, archive unrelated SOP and open Daniel A26', async () => {
const db=new PGlite();
await db.exec(`CREATE SCHEMA private; CREATE TABLE documents(id uuid PRIMARY KEY,title text,entity_type text,entity_id uuid,visibility text,requested_from text,deleted_at timestamptz,archived_at timestamptz); CREATE TABLE onboarding_tasks(id uuid,property_id uuid); CREATE TABLE owner_programs(id uuid,is_demo boolean,archived_at timestamptz,status text); CREATE TABLE owner_program_properties(property_id uuid,program_id uuid,archived_at timestamptz); CREATE TABLE ao_library_cards(id uuid,code text,stage_window text,title text); CREATE TABLE ao_home_plan_cards(id uuid,card_id uuid,linked_task_id uuid,property_id uuid,program_id uuid,join_outcome text,owner_review_id uuid,unlocked_at timestamptz,covered_reason text,covered_source text,covered_item_id uuid); CREATE TABLE owner_reviews(id uuid DEFAULT gen_random_uuid(),program_id uuid,property_id uuid,phase text,stage text,title text,recommendation text,status text,source_type text,owner_action_type text,onboarding_task_id uuid,is_demo boolean,created_by uuid,task_type text,archived_at timestamptz); CREATE TABLE audit_log(actor_id uuid,actor_label text,action text,entity_type text,entity_id uuid,entity_label text,reason text,before_value jsonb,after_value jsonb); CREATE FUNCTION private.ao_unlock(uuid,uuid) RETURNS boolean LANGUAGE plpgsql AS $$BEGIN UPDATE ao_home_plan_cards SET unlocked_at=now() WHERE id=$1; RETURN true; END$$;`);
const home='2ac3120b-cec9-4735-b4b6-c130bdab63fd', task=crypto.randomUUID(), program=crypto.randomUUID(), card=crypto.randomUUID();
await db.query(`INSERT INTO onboarding_tasks VALUES($1,$2);`,[task,home]);
await db.query(`INSERT INTO owner_programs VALUES($1,false,NULL,'active');`,[program]);
await db.query(`INSERT INTO owner_program_properties VALUES($1,$2,NULL)`,[home,program]);
await db.query(`INSERT INTO ao_library_cards VALUES($1,'A26','Start','Floor plans')`,[card]);
await db.query(`INSERT INTO ao_home_plan_cards(id,card_id,linked_task_id,property_id,program_id,join_outcome) VALUES($1,$2,$3,$4,$5,'already_covered')`,[crypto.randomUUID(),card,task,home,program]);
for(const id of ['3d354fe0-4579-43a6-964a-7e039fbec9a2',crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()]) await db.query(`INSERT INTO documents(id,title,entity_type,entity_id,visibility) VALUES($1,'fixture','onboarding_task',$2,'internal')`,[id,task]);
await db.exec(readFileSync('docs/pending/ao-transparent-files/apply.sql','utf8'));
const sharedCounts=(await db.query<{shared:number;archived:number}>(`SELECT count(*) FILTER(WHERE visibility='owner_shared')::int shared,count(*) FILTER(WHERE archived_at IS NOT NULL)::int archived FROM documents`)).rows[0];
expect(sharedCounts?.shared).toBe(3); expect(sharedCounts?.archived).toBe(1);
await db.exec(`CREATE TRIGGER share_on_insert BEFORE INSERT ON documents FOR EACH ROW EXECUTE FUNCTION private.share_ao_linked_step_file()`);
const futureHome=crypto.randomUUID(),futureTask=crypto.randomUUID();
await db.query(`INSERT INTO onboarding_tasks VALUES($1,$2)`,[futureTask,futureHome]);
await db.query(`INSERT INTO documents(id,title,entity_type,entity_id,visibility) VALUES($1,'before enrollment','onboarding_task',$2,'internal')`,[crypto.randomUUID(),futureTask]);
await db.query(`INSERT INTO owner_program_properties VALUES($1,$2,NULL)`,[futureHome,program]);
await db.query(`INSERT INTO documents(id,title,entity_type,entity_id,visibility) VALUES($1,'after enrollment','onboarding_task',$2,'internal')`,[crypto.randomUUID(),futureTask]);
const futureCounts=(await db.query<{n:number}>(`SELECT count(*)::int n FROM documents WHERE entity_id=$1 AND visibility='owner_shared'`,[futureTask])).rows[0];
expect(futureCounts?.n).toBe(2);
expect((await db.query(`SELECT join_outcome,owner_review_id,unlocked_at FROM ao_home_plan_cards`)).rows[0]).toMatchObject({join_outcome:'open'});
expect((await db.query<{n:number}>(`SELECT count(*)::int n FROM owner_reviews`)).rows[0]?.n).toBe(1);
await db.close();

});
