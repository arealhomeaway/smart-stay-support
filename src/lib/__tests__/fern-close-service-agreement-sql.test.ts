import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { portalCardView } from "@/lib/ao-ui";

const PKG = join(process.cwd(), "docs/pending/fern-close-service-agreement");
const CAPTURED = readFileSync(join(PKG, "captured-live.sql"), "utf8");
const APPLY = readFileSync(join(PKG, "apply.sql"), "utf8");
const UNDO = readFileSync(join(PKG, "undo.sql"), "utf8");

const ACTOR = "98bd6696-4018-4965-b645-0471c5ae3925";
const RACHEL = "80c6e551-e370-4ab3-bdfd-1cd7f5c39448";
const MIKE = "b3b78d70-190f-4984-bc2f-a263a74f4ad9";
const HOME = "e0fc2763-1186-4b5a-9866-2bd9ff86f55d";
const PROGRAM = "c4f09fc4-7c10-4f35-964d-ed183d7691d7";
const REVIEW = "0d2f3573-7c6a-40b9-b390-c78d66600546";
const CARD = "05b04cca-e60d-4260-a2d0-713ccbc3be56";
const OTHER_CARD = "37beb83c-815c-4e83-851a-bcf1197c15e2";
const P03_CARD = "3c1c33e2-1114-4e29-98be-4a513ae8ba1b";
const TASK_SEND = "0f064f47-a557-43fb-831c-1ee7e63f22ba";
const TASK_COUNTERSIGN = "3be0a421-7355-4ddd-9d6d-540ddf440127";
const EXPECTED_UPDATED = "2026-12-29 21:23:26.077644+00";
const UNLOCKED = "2026-12-29 21:23:26.077644+00";
const REASON = "Completed outside Resolve: the Property Management Agreement was countersigned on Dec 16.";

const SCHEMA = `
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE TABLE auth.users(id uuid primary key, deleted_at timestamptz, banned_until timestamptz);
CREATE TABLE public.user_roles(user_id uuid, role text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE FUNCTION public.has_role(_u uuid, _r text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_u AND role=_r)
$$;
CREATE FUNCTION public.is_internal_staff(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT _u='98bd6696-4018-4965-b645-0471c5ae3925'::uuid
$$;
CREATE FUNCTION public.is_onboarding_director(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.change_owner_program(uuid,uuid,text,uuid,date,jsonb,text,text,text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN NULL; END $$;

CREATE TABLE public.property_owners(id uuid primary key, active boolean);
CREATE TABLE public.properties(id uuid primary key, owner_record_id uuid, is_demo boolean);
CREATE TABLE public.tickets(id uuid primary key, property_id uuid, is_demo boolean);
CREATE TABLE public.owner_programs(
  id uuid primary key, property_id uuid, owner_record_id uuid, owner_user_id uuid,
  status text, archived_at timestamptz, is_demo boolean, notify_email boolean,
  completion_report text, completed_at timestamptz, completed_by uuid,
  report_version int, last_owner_activity_at timestamptz, notify_sms_p1 boolean,
  notify_push boolean, owner_phone text
);
CREATE TABLE public.owner_program_properties(
  id uuid primary key, program_id uuid, property_id uuid, inclusion_status text, is_demo boolean
);
CREATE TABLE public.program_members(program_id uuid, user_id uuid, role text, removed_at timestamptz);
CREATE TABLE public.owner_reviews(
  id uuid primary key, program_id uuid, property_id uuid, ticket_id uuid,
  onboarding_task_id uuid, template_id uuid, title text, status text,
  auto_ticket boolean default false, is_demo boolean default false,
  business_question text, recommendation text, evidence text, impact text,
  outcome text, photos jsonb, attachment_path text, owner_action_type text,
  decision_path text, available_from timestamptz, respond_by timestamptz,
  owner_decision text, owner_response text, responded_at timestamptz,
  closed_at timestamptz, archived_at timestamptz, created_at timestamptz,
  updated_at timestamptz
);
CREATE TABLE public.owner_review_properties(review_id uuid, property_id uuid);
CREATE TABLE public.owner_time_entries(id uuid primary key, review_id uuid);
CREATE TABLE public.owner_request_messages(id uuid primary key default gen_random_uuid(), review_id uuid);
CREATE TABLE public.owner_notifications(
  id uuid primary key default gen_random_uuid(), program_id uuid, owner_user_id uuid,
  review_id uuid, ticket_id uuid, kind text, priority text, title text, body text,
  action_path text, email_status text, sms_status text, is_demo boolean
);
CREATE TABLE public.owner_program_events(
  id uuid primary key default gen_random_uuid(), program_id uuid, property_id uuid,
  review_id uuid, kind text, summary text, actor_id uuid, reason text,
  previous_value text, new_value text, created_at timestamptz default now()
);
CREATE TABLE public.audit_log(
  id uuid primary key default gen_random_uuid(), actor_id uuid, action text,
  entity_type text, entity_id uuid, entity_label text, reason text,
  before_value jsonb, after_value jsonb, created_at timestamptz default now()
);
CREATE TABLE public.onboarding_tasks(
  id uuid primary key, property_id uuid, title text, status text,
  task_kind text, completed_at timestamptz, completed_by uuid
);
CREATE TABLE public.ao_library_cards(
  id uuid primary key, code text, title text, what_text text, opens_text text, output_fields jsonb
);
CREATE TABLE public.ao_home_plan_cards(
  id uuid primary key, program_id uuid, property_id uuid, card_id uuid, owner_review_id uuid,
  join_outcome text, unlocked_at timestamptz, deadline_at timestamptz,
  expired_at timestamptz, owner_completed_at timestamptz,
  reminder_at timestamptz, cutoff_at timestamptz, reminder_sent_at timestamptz
);
CREATE TABLE public.ao_home_plan_settings(property_id uuid primary key, automated boolean);
CREATE TABLE public.ao_contributions(id uuid primary key default gen_random_uuid(), plan_card_id uuid);
CREATE TABLE public.owner_work_saves(id uuid primary key default gen_random_uuid(), card_id uuid, program_id uuid, actor_id uuid);

CREATE FUNCTION private.owner_program_live(_status text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT _status='active' $$;
CREATE FUNCTION private.owner_current_property_for_actor(_actor uuid, _property uuid, _program uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.owner_programs p
    WHERE p.id=_program AND p.property_id=_property AND p.owner_user_id=_actor
  ) OR EXISTS(
    SELECT 1 FROM public.program_members m
    WHERE m.program_id=_program AND m.user_id=_actor AND m.removed_at IS NULL
  )
$$;
`;

const READER = `
CREATE FUNCTION public.ao_owner_portal_plan(_program uuid)
RETURNS TABLE(
  plan_card_id uuid, property_id uuid, code text, title text, what_text text,
  opens_text text, output_fields jsonb, join_outcome text, unlocked_at timestamptz,
  deadline_at timestamptz, expired_at timestamptz, owner_completed_at timestamptz,
  owner_review_id uuid
) LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT pc.id, pc.property_id, c.code, c.title, c.what_text, c.opens_text, c.output_fields,
    pc.join_outcome, pc.unlocked_at, pc.deadline_at, pc.expired_at, pc.owner_completed_at,
    pc.owner_review_id
  FROM public.ao_home_plan_cards pc
  JOIN public.ao_library_cards c ON c.id=pc.card_id
  JOIN public.ao_home_plan_settings s ON s.property_id=pc.property_id AND s.automated
  WHERE pc.program_id=_program AND pc.join_outcome IN ('locked','open')
    AND auth.uid() IS NOT NULL
    AND private.owner_current_property_for_actor(auth.uid(),pc.property_id,_program)
$$;
`;

type CardRow = {
  plan_card_id: string;
  property_id: string;
  code: string;
  title: string;
  what_text: string;
  opens_text: string;
  output_fields: unknown;
  join_outcome: "open" | "locked";
  unlocked_at: string | null;
  deadline_at: string | null;
  expired_at: string | null;
  owner_completed_at: string | null;
  owner_review_id: string;
};

async function ownerCard(db: PGlite, uid: string) {
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid]);
  const result = await db.query<CardRow>("SELECT * FROM public.ao_owner_portal_plan($1)", [PROGRAM]);
  const row = result.rows.find((card) => card.plan_card_id === CARD);
  if (!row) throw new Error("A39 is missing from the homeowner card list");
  return row;
}

async function cardState(db: PGlite) {
  const result = await db.query<{
    status: string;
    closed_at: string | null;
    expired_at: string | null;
    owner_completed_at: string | null;
    responded_at: string | null;
    owner_decision: string | null;
    owner_response: string | null;
  }>(`SELECT r.status, r.closed_at, r.responded_at, r.owner_decision, r.owner_response,
       pc.expired_at, pc.owner_completed_at
     FROM public.owner_reviews r JOIN public.ao_home_plan_cards pc ON pc.owner_review_id=r.id
     WHERE r.id='${REVIEW}' AND pc.id='${CARD}'`);
  const row = result.rows[0];
  if (!row) throw new Error("A39 has no review/card row");
  return row;
}

describe("fern-close-service-agreement staged SQL", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SCHEMA);
    await db.exec(CAPTURED);
    await db.exec(READER);

    await db.query("INSERT INTO auth.users(id) VALUES ($1),($2),($3)", [ACTOR, RACHEL, MIKE]);
    await db.query("INSERT INTO public.user_roles(user_id,role) VALUES ($1,'admin')", [ACTOR]);
    await db.query("INSERT INTO public.property_owners(id,active) VALUES ('11111111-1111-1111-1111-111111111111',true)");
    await db.query("INSERT INTO public.properties(id,owner_record_id,is_demo) VALUES ($1,'11111111-1111-1111-1111-111111111111',false)", [HOME]);
    await db.query(`INSERT INTO public.owner_programs(
      id,property_id,owner_record_id,owner_user_id,status,archived_at,is_demo,notify_email
    ) VALUES ($1,$2,'11111111-1111-1111-1111-111111111111',$3,'active',NULL,false,true)`, [PROGRAM, HOME, RACHEL]);
    await db.query("INSERT INTO public.program_members(program_id,user_id,role,removed_at) VALUES ($1,$2,'co_owner',NULL)", [PROGRAM, MIKE]);
    await db.query("INSERT INTO public.owner_program_properties(id,program_id,property_id,inclusion_status,is_demo) VALUES (gen_random_uuid(),$1,$2,'included',false)", [PROGRAM, HOME]);
    await db.query("INSERT INTO public.ao_home_plan_settings(property_id,automated) VALUES ($1,true)", [HOME]);
    await db.query(`INSERT INTO public.ao_library_cards(id,code,title,what_text,opens_text,output_fields) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','A39','Review and sign the homeowner service agreement','Review and sign the agreement','Available after setup','[]'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','A26','Review the floor plan','Review the floor plan','Available after setup','[]'),
      ('cccccccc-cccc-cccc-cccc-cccccccccccc','P03','Select essentials list and modify for additional bathrooms','Select essentials','Available after setup','[]')`);
    await db.query(`INSERT INTO public.onboarding_tasks(id,property_id,title,status,task_kind,completed_at,completed_by) VALUES
      ($1,$2,'Send the Property Management Agreement through DocuSign','open','owner_dependency',NULL,NULL),
      ($3,$2,'Review and countersign the Property Management Agreement','complete','standard','2026-12-16 20:38:09.829171+00',$4)`, [TASK_SEND, HOME, TASK_COUNTERSIGN, ACTOR]);
    await db.query(`INSERT INTO public.owner_reviews(
      id,program_id,property_id,onboarding_task_id,title,status,auto_ticket,is_demo,
      business_question,recommendation,outcome,available_from,respond_by,created_at,updated_at
    ) VALUES
      ($1,$2,$3,$4,'Review and sign the homeowner service agreement','awaiting_owner',false,false,
       'Ready to review the homeowner service agreement?','The Property Management Agreement is ready for your review.','Awaiting owner response',$5,'2027-01-01 00:00:00+00','2026-12-29 00:00:00+00',$5),
      ('a06a2d29-839a-488c-a081-cd47b0f3f480',$2,$3,NULL,'Review the floor plan','awaiting_owner',false,false,
       'Ready to review?','Review the floor plan.','Awaiting owner response',$5,'2027-01-01 00:00:00+00','2026-12-29 00:00:00+00',$5)`,
      [REVIEW, PROGRAM, HOME, TASK_SEND, EXPECTED_UPDATED]);
    await db.query(`INSERT INTO public.ao_home_plan_cards(
      id,program_id,property_id,card_id,owner_review_id,join_outcome,unlocked_at,deadline_at,expired_at,owner_completed_at
    ) VALUES
      ($1,$2,$3,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',$4,'locked',$5,'2027-01-01 00:00:00+00',NULL,NULL),
      ($6,$2,$3,'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','a06a2d29-839a-488c-a081-cd47b0f3f480','locked',$5,'2027-01-01 00:00:00+00',NULL,NULL),
      ($7,$2,$3,'cccccccc-cccc-cccc-cccc-cccccccccccc',NULL,'locked',NULL,NULL,NULL,NULL)`,
      [CARD, PROGRAM, HOME, REVIEW, UNLOCKED, OTHER_CARD, P03_CARD]);
    // Seed the already-awaiting review before installing the live AFTER trigger,
    // so the practice measures only notices created by the staged change.
    await db.exec(`
      CREATE TRIGGER owner_reviews_notify_owner
      AFTER INSERT OR UPDATE ON public.owner_reviews FOR EACH ROW
      WHEN (NOT NEW.auto_ticket) EXECUTE FUNCTION public.notify_owner_of_review();
      CREATE TRIGGER owner_opportunity_write_boundary
      BEFORE INSERT OR UPDATE OR DELETE ON public.owner_reviews FOR EACH ROW
      EXECUTE FUNCTION private.guard_owner_lifecycle_writes();
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it("closes only A39 as staff, with no owner completion, notice, hours or task changes", async () => {
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
    for (const uid of [RACHEL, MIKE]) {
      expect(portalCardView(await ownerCard(db, uid)).kind).toBe("open");
    }
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
    await db.exec(APPLY);

    const closed = await cardState(db);
    expect(closed.status).toBe("closed");
    expect(closed.closed_at).not.toBeNull();
    expect(closed.expired_at).toEqual(closed.closed_at);
    expect(closed.owner_completed_at).toBeNull();
    expect(closed.responded_at).toBeNull();
    expect(closed.owner_decision).toBeNull();
    expect(closed.owner_response).toBeNull();

    for (const uid of [RACHEL, MIKE]) {
      expect(portalCardView(await ownerCard(db, uid)).kind).toBe("closed");
    }

    const counts = await db.query<{
      notices: number;
      hours: number;
      contributions: number;
      saves: number;
      close_events: number;
      audits: number;
      other_expired: number;
      prepared_expired: number;
    }>(`SELECT
      (SELECT count(*)::int FROM public.owner_notifications WHERE review_id='${REVIEW}') notices,
      (SELECT count(*)::int FROM public.owner_time_entries WHERE review_id='${REVIEW}') hours,
      (SELECT count(*)::int FROM public.ao_contributions WHERE plan_card_id='${CARD}') contributions,
      (SELECT count(*)::int FROM public.owner_work_saves WHERE card_id='${CARD}') saves,
      (SELECT count(*)::int FROM public.owner_program_events WHERE review_id='${REVIEW}' AND kind='opportunity_closed' AND reason='${REASON}') close_events,
      (SELECT count(*)::int FROM public.audit_log WHERE action='ao.staff_card_closed' AND entity_id='${REVIEW}') audits,
      (SELECT count(*)::int FROM public.ao_home_plan_cards WHERE id='${OTHER_CARD}' AND expired_at IS NOT NULL) other_expired,
      (SELECT count(*)::int FROM public.ao_home_plan_cards WHERE id='${P03_CARD}' AND expired_at IS NOT NULL) prepared_expired`);
    const count = counts.rows[0];
    if (!count) throw new Error("Missing closure counts");
    expect(count).toEqual({
      notices: 0, hours: 0, contributions: 0, saves: 0,
      close_events: 1, audits: 1, other_expired: 0, prepared_expired: 0,
    });

    const tasks = await db.query<{ id: string; status: string }>("SELECT id,status FROM public.onboarding_tasks ORDER BY id");
    expect(tasks.rows).toEqual([
      { id: TASK_SEND, status: "open" },
      { id: TASK_COUNTERSIGN, status: "complete" },
    ]);
  });

  it("refuses to apply the exact-state closure twice", async () => {
    await expect(db.exec(APPLY)).rejects.toThrow(/Preflight failed/);
  });

  it("undoes only the staff closure, then refuses undo after owner activity", async () => {
    await db.exec(UNDO);
    const reopened = await cardState(db);
    expect(reopened.status).toBe("awaiting_owner");
    expect(reopened.closed_at).toBeNull();
    expect(reopened.expired_at).toBeNull();
    expect(reopened.owner_completed_at).toBeNull();
    for (const uid of [RACHEL, MIKE]) {
      expect(portalCardView(await ownerCard(db, uid)).kind).toBe("open");
    }
    const notices = await db.query<{ count: number }>(`SELECT count(*)::int count FROM public.owner_notifications WHERE review_id='${REVIEW}'`);
    const noticeCount = notices.rows[0];
    if (!noticeCount) throw new Error("Missing notice count");
    expect(noticeCount.count).toBe(0);

    // Re-close through the canonical staff action, then simulate later owner participation.
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [ACTOR]);
    await db.query("SELECT set_config('resolve.owner_release_batch', 'on', false)");
    const current = await db.query<{ updated_at: string }>(`SELECT updated_at FROM public.owner_reviews WHERE id='${REVIEW}'`);
    const currentRow = current.rows[0];
    if (!currentRow) throw new Error("A39 disappeared before the re-close practice");
    await db.query("SELECT public.close_owner_opportunity($1,$2,$3)", [REVIEW, currentRow.updated_at, REASON]);
    await db.query(`UPDATE public.ao_home_plan_cards SET expired_at=(SELECT closed_at FROM public.owner_reviews WHERE id='${REVIEW}') WHERE id='${CARD}'`);
    await db.query(`UPDATE public.owner_reviews SET responded_at=now() WHERE id='${REVIEW}'`);
    await expect(db.exec(UNDO)).rejects.toThrow(/Cannot undo/);
  });
});
