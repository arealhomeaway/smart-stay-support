import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const OWNER = "10000000-0000-4000-8000-000000000001";
const COOWNER = "10000000-0000-4000-8000-000000000002";
const OTHER = "10000000-0000-4000-8000-000000000003";
const ADMIN = "10000000-0000-4000-8000-000000000004";
const HOME = "20000000-0000-4000-8000-000000000001";
const PROGRAM = "30000000-0000-4000-8000-000000000001";
const RECORD = "40000000-0000-4000-8000-000000000001";
const PHOTO = "50000000-0000-4000-8000-000000000001";
let db: PGlite;
type Stay = { ownerrez_booking_id: string; clean_finished_at: string | null; reviewed_at: string | null; shared_documents: { document_id: string }[] };
async function stays(uid: string, preview = false): Promise<Stay[]> {
  await db.query("SELECT set_config('test.uid',$1,false)", [uid]);
  const result = await db.query<{ records: Stay[] }>("SELECT public.owner_stay_records($1,$2,$3) records", [PROGRAM, [HOME], preview]);
  const row = result.rows[0];
  if (!row) throw new Error("Missing reader result");
  return row.records;
}

describe("Year-round owner readers on isolated PostgreSQL", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE SCHEMA private;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
      CREATE TABLE auth.users(id uuid, deleted_at timestamptz, banned_until timestamptz);
      CREATE TABLE public.user_roles(user_id uuid, role text);
      CREATE TABLE public.property_owners(id uuid, active boolean);
      CREATE TABLE public.owner_programs(id uuid, owner_record_id uuid, is_demo boolean, archived_at timestamptz);
      CREATE TABLE public.owner_program_properties(program_id uuid, property_id uuid, inclusion_status text, archived_at timestamptz, is_demo boolean);
      CREATE TABLE public.properties(id uuid, owner_record_id uuid, is_demo boolean, archived_at timestamptz);
      CREATE TABLE public.test_members(program_id uuid, user_id uuid);
      CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=$1 AND role=$2) $$;
      CREATE FUNCTION private.is_program_member(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.test_members WHERE program_id=$1 AND user_id=$2) $$;
      CREATE FUNCTION private.demo_owner_link_ok(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION private.owner_program_readable(_actor uuid,_program_id uuid,_preview boolean DEFAULT false)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $$
        SELECT _actor IS NOT NULL AND EXISTS(
          SELECT 1 FROM auth.users a JOIN public.owner_programs p ON p.id=_program_id
          JOIN public.property_owners o ON o.id=p.owner_record_id AND o.active
          WHERE a.id=_actor AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<=now())
          AND p.archived_at IS NULL
          AND ((_preview IS TRUE AND public.has_role(_actor,'admin'))
            OR (_preview IS FALSE AND private.is_program_member(p.id,_actor)
              AND (p.is_demo=false OR private.demo_owner_link_ok(_actor,p.id))
              AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='owner')
              AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role<>'owner'))))
      $$;
      CREATE FUNCTION private.owner_current_properties(_program_id uuid,_property_ids uuid[],_preview boolean DEFAULT false)
      RETURNS TABLE(property_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $$
        SELECT h.id FROM public.owner_programs p
        JOIN public.owner_program_properties e ON e.program_id=p.id AND e.inclusion_status='included' AND e.archived_at IS NULL AND e.is_demo=p.is_demo
        JOIN public.properties h ON h.id=e.property_id AND h.owner_record_id=p.owner_record_id AND h.is_demo=p.is_demo AND h.archived_at IS NULL
        WHERE p.id=_program_id AND h.id=ANY(_property_ids) AND cardinality(_property_ids) BETWEEN 1 AND 100
          AND private.owner_program_readable(auth.uid(),p.id,_preview)
      $$;
      CREATE TABLE public.breezeway_work_orders(id uuid,property_id uuid,linked_ticket_id uuid,department text,status text,scheduled_date date,created_at timestamptz,finished_at timestamptz);
      CREATE TABLE public.tickets(id uuid,property_id uuid,is_demo boolean,ref integer,category text);
      CREATE TABLE public.documents(id uuid,original_filename text,title text,property_id uuid,entity_type text,entity_id uuid,owner_recipient_program_id uuid,owner_recipient_id uuid,is_demo boolean,visibility text,upload_status text,deleted_at timestamptz,archived_at timestamptz);
      CREATE FUNCTION public.owner_document_access(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT private.is_program_member('${PROGRAM}',$2) $$;
      CREATE TABLE public.arrival_reservations(property_id uuid,ownerrez_booking_id text,arrival_on date,departure_on date,is_block boolean,is_test boolean,status text,booking_type text);
      CREATE TABLE public.departure_clean_matches(property_id uuid,ownerrez_booking_id text,state text,confidence text,breezeway_work_order_id uuid);
      CREATE TABLE public.cleaning_reviews(property_id uuid,ownerrez_booking_id text,reviewed_at timestamptz,outcome text,linked_ticket_ids uuid[],photo_document_ids uuid[]);
      CREATE TABLE public.departure_reviews(property_id uuid,ownerrez_booking_id text,clean_completed_at timestamptz,clean_reviewed_at timestamptz,attachment_document_ids uuid[],created_at timestamptz);
      CREATE TABLE public.ao_home_plan_cards(id uuid,card_id uuid,program_id uuid,property_id uuid,join_outcome text);
      CREATE TABLE public.ao_library_cards(id uuid,code text,output_fields jsonb);
      INSERT INTO auth.users(id) VALUES ('${OWNER}'),('${COOWNER}'),('${OTHER}'),('${ADMIN}');
      INSERT INTO public.user_roles VALUES ('${OWNER}','owner'),('${COOWNER}','owner'),('${OTHER}','owner'),('${ADMIN}','admin');
      INSERT INTO public.property_owners VALUES ('${RECORD}',true);
      INSERT INTO public.owner_programs VALUES ('${PROGRAM}','${RECORD}',false,NULL);
      INSERT INTO public.properties VALUES ('${HOME}','${RECORD}',false,NULL);
      INSERT INTO public.owner_program_properties VALUES ('${PROGRAM}','${HOME}','included',NULL,false);
      INSERT INTO public.test_members VALUES ('${PROGRAM}','${OWNER}'),('${PROGRAM}','${COOWNER}');
      INSERT INTO public.arrival_reservations VALUES
        ('${HOME}','stay-1','2026-12-01','2026-12-03',false,false,'active','guest'),
        ('${HOME}','cancelled','2026-12-01','2026-12-03',false,false,'cancelled','guest'),
        ('${HOME}','block','2026-12-01','2026-12-03',true,false,'active','block'),
        ('${HOME}','test','2026-12-01','2026-12-03',false,true,'active','guest');
      INSERT INTO public.breezeway_work_orders VALUES ('${RECORD}','${HOME}',NULL,'housekeeping','Finished','2026-12-03',now(),'2026-12-03T18:00:00Z');
      INSERT INTO public.departure_clean_matches VALUES ('${HOME}','stay-1','matched','confirmed','${RECORD}');
      INSERT INTO public.cleaning_reviews VALUES ('${HOME}','stay-1',NULL,NULL,'{}',ARRAY['${PHOTO}'::uuid]);
      INSERT INTO public.documents VALUES ('${PHOTO}','appliance.jpg','File','${HOME}','property','${HOME}','${PROGRAM}','${RECORD}',false,'owner_shared','stored',NULL,NULL);
    `);
    await db.exec(readFileSync("docs/pending/active-owner-year-round/03_owner_readers.sql", "utf8"));
  });
  afterAll(async () => db?.close());

  it("shows only real stays and keeps cleaner completion separate from staff review", async () => {
    const rows = await stays(OWNER);
    expect(rows.map(row => row.ownerrez_booking_id)).toEqual(["stay-1"]);
    expect(rows[0]?.clean_finished_at).not.toBeNull();
    expect(rows[0]?.reviewed_at).toBeNull();
  });
  it("returns the confirmed shared photo without private review fields", async () => {
    const rows = await stays(OWNER);
    expect(rows[0]?.shared_documents.map(file => file.document_id)).toEqual([PHOTO]);
    expect(Object.keys(rows[0] ?? {})).not.toContain("notes");
    expect(Object.keys(rows[0] ?? {})).not.toContain("cleaner_name");
  });
  it("allows the co-owner and refuses an unrelated owner and an unapproved preview", async () => {
    expect(await stays(COOWNER)).toHaveLength(1);
    expect(await stays(OTHER)).toEqual([]);
    expect(await stays(OTHER,true)).toEqual([]);
    expect(await stays(ADMIN)).toEqual([]);
    expect(await stays(ADMIN,true)).toHaveLength(1);
  });
  it("refuses another home even when the caller belongs to the program", async () => {
    await stays(OWNER);
    const rows = await db.query<{ records: Stay[] }>("SELECT public.owner_stay_records($1,$2,false) records", [PROGRAM,[RECORD]]);
    expect(rows.rows[0]?.records).toEqual([]);
  });
  it("adds pricing once to included enabled homes and suppresses release notices without changing switches", async () => {
    await db.exec(`
      CREATE TABLE public.ao_home_plan_settings(property_id uuid,automated boolean);
      CREATE TABLE public.audit_log(actor_id uuid,actor_label text,action text,entity_type text,entity_id uuid,entity_label text,after_value jsonb);
      CREATE TABLE public.test_release_notices(id uuid);
      CREATE FUNCTION private.ao_add_plan_card(uuid,uuid,uuid,text,uuid,jsonb,uuid) RETURNS uuid LANGUAGE plpgsql AS $$
      DECLARE new_id uuid:=gen_random_uuid();
      BEGIN
        INSERT INTO public.ao_home_plan_cards VALUES(new_id,$3,$2,$1,$4);
        IF coalesce(current_setting('resolve.owner_release_batch',true),'')<>'on' THEN
          INSERT INTO public.test_release_notices VALUES(new_id);
        END IF;
        RETURN new_id;
      END $$;
      CREATE FUNCTION private.ao_unlock(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
      ALTER TABLE public.ao_home_plan_cards ADD COLUMN unlocked_at timestamptz;
      ALTER TABLE public.ao_home_plan_cards ADD COLUMN owner_completed_at timestamptz;
    `);
    // The fixture helper predates the two extra plan columns; explicitly name its insert fields.
    await db.exec(`CREATE OR REPLACE FUNCTION private.ao_add_plan_card(uuid,uuid,uuid,text,uuid,jsonb,uuid) RETURNS uuid LANGUAGE plpgsql AS $$
      DECLARE new_id uuid:=gen_random_uuid(); BEGIN
      INSERT INTO public.ao_home_plan_cards(id,card_id,program_id,property_id,join_outcome) VALUES(new_id,$3,$2,$1,$4);
      IF coalesce(current_setting('resolve.owner_release_batch',true),'')<>'on' THEN INSERT INTO public.test_release_notices VALUES(new_id); END IF;
      RETURN new_id; END $$;
      INSERT INTO public.ao_home_plan_settings VALUES('${HOME}',true),('${RECORD}',false);
      SELECT set_config('resolve.owner_release_batch','prior-value',false);
    `);
    const finish = readFileSync("docs/pending/active-owner-year-round/05_finish.sql", "utf8");
    await db.exec(finish);
    await db.exec(finish);
    const rows = await db.query<{ n: number }>("SELECT count(*)::int n FROM public.ao_home_plan_cards WHERE property_id=$1 AND card_id='a6600000-0000-4000-8000-000000000066'",[HOME]);
    expect(rows.rows[0]?.n).toBe(1);
    expect((await db.query<{ n: number }>("SELECT count(*)::int n FROM public.test_release_notices")).rows[0]?.n).toBe(0);
    expect((await db.query<{ flag: string }>("SELECT current_setting('resolve.owner_release_batch') flag")).rows[0]?.flag).toBe("prior-value");
    expect((await db.query<{ automated: boolean }>("SELECT automated FROM public.ao_home_plan_settings WHERE property_id=$1",[HOME])).rows[0]?.automated).toBe(true);
    expect((await db.query<{ automated: boolean }>("SELECT automated FROM public.ao_home_plan_settings WHERE property_id=$1",[RECORD])).rows[0]?.automated).toBe(false);
  });
});