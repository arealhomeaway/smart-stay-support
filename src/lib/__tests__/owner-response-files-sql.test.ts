// @ts-nocheck: isolated SQL fixture, row shapes are checked by assertions.
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { buildThread } from "../owner-conversation";

const read = (path: string) => readFileSync(path, "utf8");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const STAFF = U(1), OWNER = U(2), OTHER_STAFF = U(3);
const HOME = U(10), OTHER_HOME = U(11), PROGRAM = U(20), WORK = U(30), TASK = U(40);
const DOC_1 = U(50), DOC_2 = U(51), WRONG_HOME = U(52), WRONG_USER = U(53);
let db: PGlite;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const count = async (sql: string, params: unknown[] = []) => (await one<{ n: number }>(sql, params)).n;

const FIXTURE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE FUNCTION private.is_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='${STAFF}'::uuid $$;
CREATE FUNCTION public.is_onboarding_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='${STAFF}'::uuid $$;
CREATE FUNCTION private.onboarding_scope_ok(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.seat_holder(text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION public.format_property_label(jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('primary','Demo home') $$;
CREATE FUNCTION private.notify_onboarding_recipients(uuid[],uuid,text,text,text,text,uuid,text,boolean) RETURNS void LANGUAGE plpgsql AS $$ BEGIN END $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, full_name text);
CREATE TABLE public.owner_programs(id uuid PRIMARY KEY, owner_user_id uuid);
CREATE TABLE public.properties(id uuid PRIMARY KEY, nickname text, name text, address_line1 text);
CREATE TABLE public.work_items(id uuid PRIMARY KEY, kind text, status text, property_id uuid, program_id uuid, source_task_id uuid, assigned_to uuid, is_demo boolean, title text);
CREATE TABLE public.onboarding_tasks(id uuid PRIMARY KEY, property_id uuid, archived_at timestamptz, assigned_to uuid, created_by uuid);
CREATE TABLE public.onboarding_projects(id uuid PRIMARY KEY, property_id uuid, status text, project_manager uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.onboarding_follows(property_id uuid, user_id uuid);
CREATE TABLE public.owner_completion_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_item_id uuid, status text, internal_note text, follow_up_task_id uuid, owner_feedback_message_id uuid, actor_id uuid, is_demo boolean, created_at timestamptz DEFAULT now());
CREATE TABLE public.owner_request_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_item_id uuid, property_id uuid, program_id uuid, task_id uuid, author_id uuid, author_type text, author_name text, event text, body text, is_demo boolean, created_at timestamptz DEFAULT now());
CREATE TABLE public.owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), program_id uuid, owner_user_id uuid, kind text, priority text, title text, body text, action_path text, email_status text, is_demo boolean);
CREATE TABLE public.documents(id uuid PRIMARY KEY, property_id uuid, upload_status text, visibility text, uploaded_by uuid, deleted_at timestamptz, archived_at timestamptz, is_demo boolean, work_item_id uuid, owner_category text, owner_recipient_id uuid, owner_recipient_program_id uuid);
CREATE TABLE public.audit_log(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid, actor_label text, action text, entity_type text, entity_id uuid, entity_label text, reason text, after_value jsonb);
INSERT INTO public.profiles VALUES ('${STAFF}','Project Manager');
INSERT INTO public.owner_programs VALUES ('${PROGRAM}','${OWNER}');
INSERT INTO public.properties VALUES ('${HOME}','Demo home',NULL,NULL),('${OTHER_HOME}','Other home',NULL,NULL);
INSERT INTO public.work_items VALUES ('${WORK}','opportunity','complete','${HOME}','${PROGRAM}','${TASK}',NULL,false,'Send mood boards');
INSERT INTO public.onboarding_tasks VALUES ('${TASK}','${HOME}',NULL,'${STAFF}','${STAFF}');
INSERT INTO public.documents(id,property_id,upload_status,visibility,uploaded_by,is_demo) VALUES
 ('${DOC_1}','${HOME}','stored','owner_shared','${STAFF}',false),
 ('${DOC_2}','${HOME}','stored','owner_shared','${STAFF}',false),
 ('${WRONG_HOME}','${OTHER_HOME}','stored','owner_shared','${STAFF}',false),
 ('${WRONG_USER}','${HOME}','stored','owner_shared','${OTHER_STAFF}',false);
`;

describe("owner response files isolated apply and undo", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(FIXTURE);
    const undo = read("docs/pending/owner-response-files/99-undo.sql");
    const oldFunction = undo.match(/CREATE OR REPLACE FUNCTION public\.record_owner_completion_review\([\s\S]*?END \$function\$;/)?.[0];
    if (!oldFunction) throw new Error("Captured review function missing");
    await db.exec(oldFunction);
    await db.exec(read("docs/pending/owner-response-files/00-preflight.sql"));
    await db.exec(read("docs/pending/owner-response-files/01-apply.sql"));
    await db.exec("GRANT USAGE ON SCHEMA public TO authenticated; GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;");
    await db.exec("SET ROLE authenticated");
    await db.query("SELECT set_config('test.uid',$1,false)", [STAFF]);
  });
  afterAll(async () => { await db.close(); });

  it("saves one staff response with two owner-shared files and view-ready IDs", async () => {
    await db.query("SELECT public.record_owner_completion_review($1,'reviewed',NULL,NULL,'Here is V2 of the mood boards.',ARRAY[$2,$3]::uuid[])", [WORK,DOC_1,DOC_2]);
    const message = await one<{ body:string; attachment_document_ids:string[]; author_name:string }>("SELECT * FROM public.owner_request_messages WHERE work_item_id=$1", [WORK]);
    expect(message.body).toContain("V2");
    expect(message.attachment_document_ids).toEqual([DOC_1,DOC_2]);
    expect(message.author_name).toBe("Project Manager");
    const docs = (await db.query<{id:string;work_item_id:string;owner_category:string;owner_recipient_id:string;owner_recipient_program_id:string}>("SELECT * FROM public.documents WHERE id=ANY($1) ORDER BY id", [[DOC_1,DOC_2]])).rows;
    expect(docs).toHaveLength(2);
    for (const d of docs) {
      expect(d.work_item_id).toBe(WORK);
      expect(d.owner_category).toBe("participation");
      expect(d.owner_recipient_id).toBe(OWNER);
      expect(d.owner_recipient_program_id).toBe(PROGRAM);
    }
    expect(await count("SELECT count(*)::int n FROM public.owner_completion_reviews WHERE work_item_id=$1 AND status='reviewed'", [WORK])).toBe(1);
    expect(await count("SELECT count(*)::int n FROM public.owner_notifications WHERE program_id=$1 AND email_status='skipped'", [PROGRAM])).toBe(1);
  });

  it("requires written feedback with files and refuses wrong-home or another uploader's files", async () => {
    await expect(db.query("SELECT public.record_owner_completion_review($1,'needs_review',NULL,NULL,NULL,ARRAY[$2]::uuid[])", [WORK,DOC_1])).rejects.toThrow(/Write feedback/);
    await expect(db.query("SELECT public.record_owner_completion_review($1,'needs_review',NULL,NULL,'File for you',ARRAY[$2]::uuid[])", [WORK,WRONG_HOME])).rejects.toThrow(/Each response file/);
    await expect(db.query("SELECT public.record_owner_completion_review($1,'needs_review',NULL,NULL,'File for you',ARRAY[$2]::uuid[])", [WORK,WRONG_USER])).rejects.toThrow(/Each response file/);
    expect(await count("SELECT count(*)::int n FROM public.owner_request_messages WHERE work_item_id=$1", [WORK])).toBe(1);
  });

  it("keeps the existing five-part review call and carries attachments through the thread", async () => {
    await db.query("SELECT public.record_owner_completion_review($1,'needs_review',NULL,NULL,'Reviewed without a new file')", [WORK]);
    const message = await one<{attachment_document_ids:string[]}>("SELECT * FROM public.owner_request_messages WHERE body='Reviewed without a new file'");
    expect(message.attachment_document_ids).toEqual([]);
    const thread = buildThread([], [{ id:"m1", author_type:"staff", author_name:"Project Manager", body:"Here is V2", event:null, created_at:"2026-12-01T00:00:00Z", attachments:[{document_id:DOC_1,name:"Mood boards V2.pdf"}] }]);
    expect(thread[0]?.attachments).toEqual([{document_id:DOC_1,name:"Mood boards V2.pdf"}]);
  });

  it("undo stops new file-aware calls and preserves saved messages and file links", async () => {
    await db.exec("RESET ROLE");
    await db.exec(read("docs/pending/owner-response-files/99-undo.sql"));
    await db.exec("SET ROLE authenticated");
    await db.query("SELECT set_config('test.uid',$1,false)", [STAFF]);
    await expect(db.query("SELECT public.record_owner_completion_review($1,'needs_review',NULL,NULL,'New file',ARRAY[$2]::uuid[])", [WORK,DOC_1])).rejects.toThrow(/permission denied/);
    expect(await count("SELECT count(*)::int n FROM public.owner_request_messages WHERE work_item_id=$1", [WORK])).toBe(2);
    expect(await count("SELECT count(*)::int n FROM public.documents WHERE work_item_id=$1", [WORK])).toBe(2);
    expect(await count("SELECT count(*)::int n FROM public.audit_log WHERE action='owner_response_files_undone'")).toBe(1);
  });
});
