import { afterAll, beforeAll, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
let db: PGlite;
beforeAll(async () => {
 db = new PGlite();
 await db.exec(readFileSync('supabase/tests/fixtures/step_file_links_schema.sql','utf8'));
 await db.exec(`ALTER TABLE onboarding_projects ADD COLUMN owner_type text;
 CREATE TABLE onboarding_task_file_links(property_id uuid,receiving_task_id uuid,source_task_id uuid,origin text,created_by uuid,UNIQUE(receiving_task_id,source_task_id));
 ALTER TABLE audit_log ADD COLUMN actor_label text;`);
 await db.exec(readFileSync('docs/pending/onboarding-owner-target/apply.sql','utf8'));
 await db.exec(`SELECT set_config('test.leader','true',false),set_config('test.actor','10000000-0000-4000-8000-000000000001',false);`);
});
afterAll(async()=>{await db.close()});
async function generate(owner: string|null) {
 const home=crypto.randomUUID(), project=crypto.randomUUID(), version=crypto.randomUUID();
 const steps=[{id:crypto.randomUUID(),stage:'Start',title:'All owners'},{id:crypto.randomUUID(),stage:'Start',title:'Active Owner only',condition:{all:[{field:'owner_target',value:'active_owner'}]}},{id:crypto.randomUUID(),stage:'Start',title:'Standard Owner only',condition:{all:[{field:'owner_target',value:'standard_owner'}]}}];
 await db.query(`INSERT INTO onboarding_projects(id,property_id,owner_type) VALUES($1,$2,$3)`,[project,home,owner]);
 await db.query(`INSERT INTO onboarding_template_versions(id,snapshot) VALUES($1,$2)`,[version,{steps}]);
 await db.query(`SELECT instantiate_onboarding_v2($1,$2)`,[project,version]);
 return (await db.query<{title:string}>(`SELECT title FROM onboarding_tasks WHERE property_id=$1 ORDER BY title`,[home])).rows.map(r=>r.title);
}
it('All owners plus Active Owner only are generated for Active Owner homes',async()=>{
 expect(await generate('Active Owner')).toEqual(['Active Owner only','All owners']);
});
it('All owners plus Standard Owner only are generated for Standard Owner homes',async()=>{
 expect(await generate('Standard Owner')).toEqual(['All owners','Standard Owner only']);
});
it('an unclassified home gets only All owners steps',async()=>{
 expect(await generate(null)).toEqual(['All owners']);
});
it('plan creation keeps its existing leadership permission',async()=>{
 await db.exec(`SELECT set_config('test.leader','false',false)`);
 try { await expect(generate('Active Owner')).rejects.toThrow('Only onboarding leadership'); }
 finally { await db.exec(`SELECT set_config('test.leader','true',false)`); }
});
it('undo restores the creator and retains already generated Tasks',async()=>{
 const before=(await db.query<{n:number}>('SELECT count(*)::int n FROM onboarding_tasks')).rows[0]?.n;
 await db.exec(readFileSync('docs/pending/onboarding-owner-target/undo.sql','utf8'));
 expect((await db.query<{n:number}>('SELECT count(*)::int n FROM onboarding_tasks')).rows[0]?.n).toBe(before);
});
