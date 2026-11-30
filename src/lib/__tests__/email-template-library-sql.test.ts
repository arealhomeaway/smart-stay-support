import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

let db: PGlite;
const ids = {
  admin: '00000000-0000-0000-0000-000000000001',
  director: '00000000-0000-0000-0000-000000000002',
  pm: '00000000-0000-0000-0000-000000000003',
  supervisor: '00000000-0000-0000-0000-000000000004',
  coordinator: '00000000-0000-0000-0000-000000000005',
  owner: '00000000-0000-0000-0000-000000000006',
};
async function as(user: string, sql: string) {
  await db.exec(`SELECT set_config('request.jwt.claim.sub','${user}',false); SET ROLE authenticated;`);
  try { return await db.query(sql); } finally { await db.exec('RESET ROLE;'); }
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE public.user_roles(user_id uuid,role text);
    INSERT INTO user_roles VALUES ('${ids.admin}','admin'),('${ids.director}','director'),('${ids.pm}','onboarding'),('${ids.supervisor}','manager'),('${ids.coordinator}','tech'),('${ids.owner}','owner');
    CREATE FUNCTION public.has_role(_user_id uuid,_role text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_user_id AND role=_role) $$;
    CREATE FUNCTION public.is_staff(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_user_id AND role!='owner') $$;
    CREATE FUNCTION public.is_onboarding_director(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT public.has_role(_user_id,'director') $$;
    CREATE FUNCTION public.is_supervisor(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT public.has_role(_user_id,'admin') OR public.has_role(_user_id,'manager') $$;
    CREATE TABLE public.email_templates(id int PRIMARY KEY,name text,contexts text[],body text);
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.email_templates TO authenticated;
    GRANT ALL ON public.email_templates TO service_role;
    ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
    CREATE POLICY old_read ON public.email_templates FOR SELECT TO authenticated USING(public.is_staff(auth.uid()));
    CREATE POLICY old_update ON public.email_templates FOR UPDATE TO authenticated USING(public.is_supervisor(auth.uid()) OR public.is_onboarding_director(auth.uid())) WITH CHECK(public.is_supervisor(auth.uid()) OR public.is_onboarding_director(auth.uid()));
    CREATE POLICY old_insert ON public.email_templates FOR INSERT TO authenticated WITH CHECK(public.is_supervisor(auth.uid()) OR public.is_onboarding_director(auth.uid()));
    CREATE POLICY old_delete ON public.email_templates FOR DELETE TO authenticated USING(public.is_supervisor(auth.uid()));
    INSERT INTO public.email_templates VALUES(1,'Introduction',ARRAY['onboarding_task'],'Original onboarding body'),(2,'Issue notice',ARRAY['ticket'],'Original operations body'),(3,'Mixed',ARRAY['onboarding_task','ticket'],'Mixed body');
  `);
  await db.exec(readFileSync('docs/pending/email-template-libraries/apply.sql','utf8'));
});
afterAll(async () => { await db.close(); });

describe('database department boundaries, isolated practice', () => {
  it('project managers only read onboarding', async () => {
    expect((await as(ids.pm,'SELECT id FROM email_templates ORDER BY id')).rows).toEqual([{ id: 1 }]);
    expect((await as(ids.pm,"UPDATE email_templates SET body='changed' WHERE id=1 RETURNING id")).rows).toEqual([]);
  });
  it('operations staff only read operations', async () => {
    expect((await as(ids.coordinator,'SELECT id FROM email_templates ORDER BY id')).rows).toEqual([{ id: 2 }]);
    expect((await as(ids.supervisor,'SELECT id FROM email_templates ORDER BY id')).rows).toEqual([{ id: 2 }]);
  });
  it('a supervisor cannot target an onboarding edit', async () => {
    expect((await as(ids.supervisor,"UPDATE email_templates SET body='changed' WHERE id=1 RETURNING id")).rows).toEqual([]);
  });
  it('directors and admin read both libraries but never mixed templates', async () => {
    for (const user of [ids.director, ids.admin]) expect((await as(user,'SELECT id FROM email_templates ORDER BY id')).rows).toEqual([{ id: 1 }, { id: 2 }]);
  });
  it('homeowners have no template access', async () => {
    expect((await as(ids.owner,'SELECT id FROM email_templates')).rows).toEqual([]);
  });
  it('a matching director edit is retained and reaches the next read', async () => {
    expect((await as(ids.director,"UPDATE email_templates SET body='Updated introduction' WHERE id=1 RETURNING body")).rows).toEqual([{ body: 'Updated introduction' }]);
    expect((await as(ids.pm,'SELECT body FROM email_templates WHERE id=1')).rows).toEqual([{ body: 'Updated introduction' }]);
    await db.exec("UPDATE email_templates SET body='Original onboarding body' WHERE id=1");
  });
  it('mixed department inserts are refused', async () => {
    await expect(as(ids.admin,"INSERT INTO email_templates VALUES(4,'Invalid',ARRAY['ticket','onboarding_task'],'body')")).rejects.toThrow();
  });
  it('undo restores original policies and leaves original template data unchanged', async () => {
    const before = (await db.query('SELECT * FROM email_templates ORDER BY id')).rows;
    await db.exec(readFileSync('docs/pending/email-template-libraries/apply.undo.sql','utf8'));
    expect((await as(ids.pm,'SELECT id FROM email_templates ORDER BY id')).rows).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect((await db.query('SELECT * FROM email_templates ORDER BY id')).rows).toEqual(before);
    expect((await db.query("SELECT policyname FROM pg_policies WHERE tablename='email_templates' ORDER BY policyname")).rows).toEqual([{ policyname: 'old_delete' }, { policyname: 'old_insert' }, { policyname: 'old_read' }, { policyname: 'old_update' }]);
  });
});