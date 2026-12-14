import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const ADMIN = "00000000-0000-4000-8000-000000000001";
const OTHER_HOME = "00000000-0000-4000-8000-000000000099";
const baseSql = readFileSync("docs/pending/property-delete/01_property_delete.sql", "utf8");
// The live migration stored this function without SQL comment lines; match that captured definition.
const currentDeleteSql = readFileSync("docs/pending/property-delete-fix2/01_fix.sql", "utf8").split("\n").filter((line) => !line.trimStart().startsWith("--")).join("\n");
const applySql = readFileSync("docs/pending/property-delete-help-links/apply.sql", "utf8");
const undoSql = readFileSync("docs/pending/property-delete-help-links/undo.sql", "utf8");
let db: PGlite;
let beforeDefinitions: { check: string; delete: string };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('qa.uid',true),'')::uuid $$;
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE functional_roles(code text,current_seat_holder uuid);
    CREATE TABLE coverage_overrides(role_code text,user_id uuid,kind text,starts_at timestamptz,ends_at timestamptz,created_at timestamptz DEFAULT now());
    CREATE FUNCTION private.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=u AND role=r) $$;
    CREATE FUNCTION public.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT private.has_role(u,r) $$;
    CREATE FUNCTION public.seat_override_at(_role_code text,_at timestamptz DEFAULT now()) RETURNS TABLE(kind text,user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT o.kind,o.user_id FROM coverage_overrides o WHERE o.role_code=_role_code AND _at>=o.starts_at AND _at<o.ends_at ORDER BY o.created_at DESC LIMIT 1 $$;
    CREATE FUNCTION public.seat_holder_at(_role_code text,_at timestamptz DEFAULT now()) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT COALESCE((SELECT o.user_id FROM seat_override_at(_role_code,_at) o WHERE o.kind='cover'),(SELECT r.current_seat_holder FROM functional_roles r WHERE r.code=_role_code)) $$;
    CREATE FUNCTION private.is_director(u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT public.has_role(u,'admin') OR public.seat_holder_at('director_ops')=u $$;
    CREATE FUNCTION public.is_director(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT private.is_director(u) $$;
    CREATE FUNCTION public.is_onboarding_director(u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT false $$;
    INSERT INTO user_roles VALUES('${ADMIN}','admin');
    CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text);
    INSERT INTO profiles VALUES('${ADMIN}','Admin');
    CREATE TABLE properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),address_line1 text,unit text,city text,state text,postal_code text,lifecycle_status text DEFAULT 'onboarding',ownerrez_property_id text,handoff_accepted_at timestamptz);
    CREATE TABLE onboarding_projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),handoff_state text DEFAULT 'in_progress',ops_accepted_at timestamptz,role_assignments jsonb);
    CREATE TABLE onboarding_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),project_id uuid REFERENCES onboarding_projects(id));
    CREATE TABLE onboarding_notes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),task_id uuid REFERENCES onboarding_tasks(id) ON DELETE CASCADE);
    CREATE TABLE onboarding_project_stagers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid REFERENCES onboarding_projects(id));
    CREATE TABLE documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),entity_type text,entity_id uuid,storage_path text,external_url text);
    CREATE TABLE property_handoffs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),status text);
    CREATE TABLE tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_programs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_program_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),onboarding_task_id uuid REFERENCES onboarding_tasks(id),responded_at timestamptz,owner_decision text,owner_response text);
    CREATE TABLE owner_review_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),review_id uuid REFERENCES owner_reviews(id),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),review_id uuid REFERENCES owner_reviews(id));
    CREATE TABLE owner_time_entry_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entry_id uuid REFERENCES owner_time_entries(id),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_request_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),review_id uuid REFERENCES owner_reviews(id),task_id uuid REFERENCES onboarding_tasks(id),author_type text);
    CREATE TABLE approvals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),entity_id uuid,decided_at timestamptz,responded_at timestamptz,status text);
    CREATE TABLE work_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),responded_at timestamptz,owner_response jsonb);
    CREATE TABLE help_tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),ticket_number integer,description text,kind text DEFAULT 'issue',status text DEFAULT 'new',property_id uuid REFERENCES properties(id),property_label text,submitted_by uuid,submitted_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
    CREATE TABLE help_ticket_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),ticket_id uuid REFERENCES help_tickets(id),kind text,author_id uuid,author_name text,body text,email_recipient text,email_status text,created_at timestamptz DEFAULT now());
    CREATE TABLE audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid,actor_label text,action text,entity_type text,entity_id uuid,entity_label text,reason text,before_value jsonb,after_value jsonb,created_at timestamptz DEFAULT now());
    CREATE FUNCTION keep_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Audit history is permanent'; END $$;
    CREATE TRIGGER immutable_audit BEFORE DELETE OR UPDATE ON audit_log FOR EACH ROW EXECUTE FUNCTION keep_audit();
    GRANT USAGE ON SCHEMA public,auth TO authenticated;
    GRANT SELECT,DELETE ON properties TO authenticated;
  `);
  for (const tab of ["expenses", "financial_requests", "onboarding_budgets", "onboarding_budget_lines", "utility_costs", "statement_reconciliations", "claims", "guest_recovery", "expense_recoveries"]) {
    await db.exec(`CREATE TABLE ${tab}(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),project_id uuid,task_id uuid,approval_id uuid)`);
  }
  await db.exec(baseSql);
  await db.exec(currentDeleteSql);
  beforeDefinitions = await definitions();
  await db.exec(applySql);
  await asAdmin();
});

afterAll(async () => { await db.close(); });

async function asAdmin() { await db.query("select set_config('qa.uid',$1,false)", [ADMIN]); }
async function definitions() {
  const row = (await db.query<{ check: string; delete: string }>(`SELECT pg_get_functiondef('public.check_onboarding_property_delete(uuid)'::regprocedure) AS "check",pg_get_functiondef('public.delete_onboarding_property(uuid,text,text)'::regprocedure) AS "delete"`)).rows[0];
  if (!row) throw new Error("Deletion definitions unavailable");
  return row;
}
async function seedHome(id?: string) {
  const result = await db.query<{ id: string }>(`INSERT INTO properties(id,address_line1,city,state,postal_code) VALUES(coalesce($1,gen_random_uuid()),'100 Practice St','Tulsa','OK','74101') RETURNING id`, [id ?? null]);
  const homeId = result.rows[0]?.id;
  if (!homeId) throw new Error("Home seed failed");
  return homeId;
}
async function seedHelp(homeId: string, ticketNumber: number) {
  const result = await db.query<{ id: string }>(`INSERT INTO help_tickets(property_id,property_label,ticket_number,description,submitted_by) VALUES($1,'100 Practice St',$2,'Keep this exact feedback',$3) RETURNING id`, [homeId, ticketNumber, ADMIN]);
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Help seed failed");
  return id;
}
async function check(homeId: string) {
  return (await db.query<{ r: { allowed: boolean; reasons: string[] } }>("select check_onboarding_property_delete($1) r", [homeId])).rows[0]?.r;
}
async function del(homeId: string) {
  return (await db.query<{ r: { auditId: string; helpTicketsPreserved: number } }>("select delete_onboarding_property($1,'100 Practice St, Tulsa, OK 74101','Owner-confirmed test cleanup') r", [homeId])).rows[0]?.r;
}

describe("Property deletion retains Help tickets", () => {
  it("allows an otherwise eligible home and retains its Help ticket and history", async () => {
    const homeId = await seedHome();
    const helpId = await seedHelp(homeId, 8801);
    await db.query("INSERT INTO help_ticket_events(ticket_id,kind,body) VALUES($1,'note','Original history stays')", [helpId]);
    expect((await check(homeId))?.allowed).toBe(true);
    const result = await del(homeId);
    expect(result?.helpTicketsPreserved).toBe(1);
    const ticket = (await db.query<{ property_id: string | null; description: string; status: string }>("SELECT property_id,description,status FROM help_tickets WHERE id=$1", [helpId])).rows[0];
    expect(ticket).toEqual({ property_id: null, description: "Keep this exact feedback", status: "new" });
    const events = (await db.query<{ kind: string; body: string; author_id: string; email_status: string | null }>("SELECT kind,body,author_id,email_status FROM help_ticket_events WHERE ticket_id=$1 ORDER BY created_at,id", [helpId])).rows;
    expect(events).toHaveLength(2);
    expect(events[0]?.body).toBe("Original history stays");
    expect(events[1]?.kind).toBe("note");
    expect(events[1]?.body).toBe("Linked home 100 Practice St, Tulsa, OK 74101 was removed. This Help ticket and all its history are retained.");
    expect(events[1]?.author_id).toBe(ADMIN);
    expect(events[1]?.email_status).toBeNull();
    expect((await db.query("SELECT 1 FROM properties WHERE id=$1", [homeId])).rows).toHaveLength(0);
    const audit = (await db.query<{ after_value: { helpTicketsPreserved: number } }>("SELECT after_value FROM audit_log WHERE id=$1", [result?.auditId])).rows[0];
    expect(audit?.after_value.helpTicketsPreserved).toBe(1);
  });

  it("retains every ticket on the home and leaves another home's ticket untouched", async () => {
    const homeId = await seedHome();
    const otherId = await seedHome(OTHER_HOME);
    const first = await seedHelp(homeId, 8802);
    const second = await seedHelp(homeId, 8803);
    const other = await seedHelp(otherId, 8804);
    expect((await del(homeId))?.helpTicketsPreserved).toBe(2);
    expect((await db.query("SELECT count(*)::int AS n FROM help_tickets WHERE id IN($1,$2) AND property_id IS NULL", [first, second])).rows[0]).toEqual({ n: 2 });
    expect((await db.query("SELECT count(*)::int AS n FROM help_ticket_events WHERE ticket_id IN($1,$2) AND kind='note'", [first, second])).rows[0]).toEqual({ n: 2 });
    expect((await db.query("SELECT property_id FROM help_tickets WHERE id=$1", [other])).rows[0]).toEqual({ property_id: otherId });
  });

  it("keeps the Operations-ticket guard and rolls back the Help unlink and note", async () => {
    const homeId = await seedHome();
    const helpId = await seedHelp(homeId, 8805);
    await db.query("INSERT INTO tickets(property_id) VALUES($1)", [homeId]);
    const checked = await check(homeId);
    expect(checked?.allowed).toBe(false);
    expect(checked?.reasons).toContain("Operations tickets are on file.");
    await expect(del(homeId)).rejects.toThrow("Operations tickets are on file.");
    expect((await db.query("SELECT property_id FROM help_tickets WHERE id=$1", [helpId])).rows[0]).toEqual({ property_id: homeId });
    expect((await db.query("SELECT 1 FROM help_ticket_events WHERE ticket_id=$1", [helpId])).rows).toHaveLength(0);
    expect((await db.query("SELECT 1 FROM properties WHERE id=$1", [homeId])).rows).toHaveLength(1);
  });

  it("refuses a repeated application instead of replacing a changed function", async () => {
    await expect(db.exec(applySql)).rejects.toThrow("changed since preflight");
  });

  it("undo restores both exact prior definitions", async () => {
    await db.exec(undoSql);
    expect(await definitions()).toEqual(beforeDefinitions);
  });
});
