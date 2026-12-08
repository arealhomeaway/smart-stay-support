-- Isolated PostgreSQL practice schema. No live objects or data.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA auth, private TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE public.staff(id uuid PRIMARY KEY, is_admin boolean NOT NULL DEFAULT false);
CREATE FUNCTION public.is_internal_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1) $$;
CREATE FUNCTION private.ao_is_editor(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE id=$1 AND is_admin) $$;

CREATE TABLE public.ao_library_cards(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version integer NOT NULL DEFAULT 1, title text NOT NULL,
 what_text text NOT NULL DEFAULT '', why_text text NOT NULL DEFAULT '', how_text text NOT NULL DEFAULT '',
 required_output text NOT NULL DEFAULT '', documentation_note text NOT NULL DEFAULT '', est_hours_min numeric, est_hours_max numeric,
 lane text NOT NULL, stage_window text NOT NULL, team_needs_this boolean NOT NULL DEFAULT false, lock_rule text NOT NULL DEFAULT 'none',
 linked_template_task_ids uuid[] NOT NULL DEFAULT '{}', code text NOT NULL UNIQUE, status text NOT NULL DEFAULT 'draft', card_group text NOT NULL DEFAULT '',
 event_triggered boolean NOT NULL DEFAULT false, opens_text text NOT NULL DEFAULT '', deadline_text text NOT NULL DEFAULT '',
 deadline_business_days int, deadline_calendar_days int, cutoff_rule text NOT NULL DEFAULT 'next_business_day_9am', cutoff_business_days int NOT NULL DEFAULT 1,
 takeover_text text NOT NULL DEFAULT '', output_fields jsonb NOT NULL DEFAULT '[]', retired_at timestamptz, updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(), once_per_owner boolean NOT NULL DEFAULT false, owner_needed boolean NOT NULL DEFAULT false);
CREATE TABLE public.ao_library_card_history(id bigserial PRIMARY KEY,card_id uuid,version int,snapshot jsonb,changed_by uuid,changed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.ao_home_plan_settings(property_id uuid PRIMARY KEY,automated boolean NOT NULL DEFAULT false,updated_by uuid,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.ao_home_plan_settings_history(id bigserial PRIMARY KEY,property_id uuid,automated boolean,changed_by uuid,changed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.ao_home_plan_cards(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid NOT NULL,program_id uuid NOT NULL,card_id uuid NOT NULL,card_version int NOT NULL,
 join_outcome text NOT NULL,owner_review_id uuid,linked_task_id uuid,unlocked_at timestamptz,unlocked_by uuid,deadline_at timestamptz,
 reminder_at timestamptz,cutoff_at timestamptz,reminder_sent_at timestamptz,expired_at timestamptz,owner_completed_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 covered_reason text,covered_source text,covered_item_id uuid,UNIQUE(property_id,card_id));
CREATE TABLE public.ao_contributions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),plan_card_id uuid,property_id uuid,program_id uuid,card_id uuid,submitted_by uuid,field_values jsonb NOT NULL DEFAULT '{}',files jsonb NOT NULL DEFAULT '[]',submitted_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.ao_contribution_changes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),plan_card_id uuid,contribution_id uuid,property_id uuid,program_id uuid,changed_by uuid,before_values jsonb,after_values jsonb,before_files jsonb,after_files jsonb,chat_message_id uuid);

CREATE TABLE public.properties(id uuid PRIMARY KEY,name text,is_demo boolean NOT NULL DEFAULT false);
CREATE TABLE public.owner_programs(id uuid PRIMARY KEY,property_id uuid,owner_user_id uuid,status text NOT NULL DEFAULT 'active',is_demo boolean NOT NULL DEFAULT false,archived_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.owner_program_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid,property_id uuid,inclusion_status text NOT NULL DEFAULT 'included',archived_at timestamptz,is_demo boolean NOT NULL DEFAULT false);
CREATE TABLE public.owner_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid,property_id uuid,phase text,stage text,title text,recommendation text,status text NOT NULL DEFAULT 'prepared',
 source_type text,owner_action_type text,onboarding_task_id uuid,is_demo boolean NOT NULL DEFAULT false,created_by uuid,task_type text,available_from timestamptz,respond_by date,
 responded_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz,outcome text,archived_at timestamptz,auto_ticket boolean NOT NULL DEFAULT false,
 owner_response text,owner_update_revision int,ticket_id uuid);
CREATE TABLE public.onboarding_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid,template_task_id uuid,status text,archived_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),assigned_to uuid);
CREATE TABLE public.documents(id uuid PRIMARY KEY,deleted_at timestamptz,property_id uuid,entity_type text,entity_id uuid,uploaded_by uuid);
CREATE TABLE public.work_items(id uuid PRIMARY KEY,property_id uuid,title text,status text,response_types text[]);
CREATE TABLE public.approvals(id uuid PRIMARY KEY,property_id uuid,status text,title text,updated_at timestamptz);
CREATE TABLE public.owner_request_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),review_id uuid);
CREATE TABLE public.owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid,owner_user_id uuid,review_id uuid,kind text,priority text,title text,body text,email_status text,is_demo boolean);
CREATE TABLE public.staff_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,kind text,title text,body text,entity_type text,entity_id uuid,email_status text,is_demo boolean);
CREATE TABLE public.owner_time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid,review_id uuid,owner_user_id uuid,entry_date date,minutes int,activity text,flagged boolean NOT NULL DEFAULT false);
CREATE TABLE public.owner_work_saves(
 id uuid PRIMARY KEY,program_id uuid,actor_id uuid,source text,card_id uuid,title text,entry_id uuid,field_values jsonb,files jsonb,property_ids uuid[],saved_at timestamptz NOT NULL DEFAULT now(),supersedes uuid,flagged boolean NOT NULL DEFAULT false);
CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid,actor_label text,action text,entity_type text,entity_id uuid,entity_label text,reason text,before_value jsonb,after_value jsonb,created_at timestamptz NOT NULL DEFAULT now());

CREATE FUNCTION private.owner_current_property_for_actor(uuid,uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM public.owner_programs op WHERE op.id=$3 AND op.owner_user_id=$1 AND op.archived_at IS NULL) $$;
CREATE FUNCTION private.lock_owner_time_program(uuid,uuid,boolean,boolean) RETURNS public.owner_programs LANGUAGE plpgsql STABLE AS $$
DECLARE p public.owner_programs; BEGIN SELECT * INTO p FROM public.owner_programs WHERE id=$1 AND owner_user_id=$2 AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF; RETURN p; END $$;
CREATE FUNCTION private.ao_add_business_days(date,int) RETURNS date LANGUAGE sql IMMUTABLE AS $$ SELECT $1+$2 $$;
CREATE FUNCTION private.ao_central(date,int) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT (($1::timestamp + make_interval(hours=>$2)) AT TIME ZONE 'America/Chicago') $$;
CREATE FUNCTION private.ao_home_stage(uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('test.stage',true),''),'onboarding_early') $$;
CREATE FUNCTION private.ao_card_coverage(uuid,text,uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT NULL::jsonb $$;
CREATE FUNCTION private.ao_ops_card_rule(text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$;
CREATE FUNCTION private.ao_opens_at_handoff(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.post_home_chat_message(uuid,text,text,jsonb,uuid[]) RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
CREATE FUNCTION private.record_homeowner_update(uuid,uuid,text,uuid,text,uuid,text,text,uuid) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
CREATE FUNCTION public.log_owner_time_entry(_entry jsonb,_properties uuid[]) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE eid uuid; BEGIN INSERT INTO public.owner_time_entries AS ote(program_id,review_id,owner_user_id,entry_date,minutes,activity)
 VALUES ((_entry->>'programId')::uuid,nullif(_entry->>'reviewId','')::uuid,auth.uid(),(_entry->>'entryDate')::date,(_entry->>'minutes')::int,_entry->>'activity') RETURNING ote.id INTO eid; RETURN eid; END $$;
CREATE FUNCTION public.owner_update_time_entry(uuid,jsonb) RETURNS uuid LANGUAGE sql AS $$ SELECT $1 $$;
CREATE FUNCTION private.test_owner_review_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF coalesce(current_setting('resolve.owner_release_batch',true),'off')<>'on' THEN
 INSERT INTO public.owner_notifications(program_id,review_id,kind,title,email_status) VALUES (NEW.program_id,NEW.id,'test','Test','pending');
END IF; RETURN NEW; END $$;
CREATE TRIGGER test_owner_review_notice AFTER INSERT ON public.owner_reviews FOR EACH ROW EXECUTE FUNCTION private.test_owner_review_notice();

INSERT INTO public.staff VALUES ('98bd6696-4018-4965-b645-0471c5ae3925',true);
INSERT INTO public.properties VALUES ('e0fc2763-1186-4b5a-9866-2bd9ff86f55d','Practice home',false),('10000000-0000-4000-8000-000000000001','Future home',false);
INSERT INTO public.owner_programs VALUES ('c4f09fc4-7c10-4f35-964d-ed183d7691d7','e0fc2763-1186-4b5a-9866-2bd9ff86f55d','20000000-0000-4000-8000-000000000001','active',false,NULL,now());
INSERT INTO public.owner_program_properties(program_id,property_id) VALUES ('c4f09fc4-7c10-4f35-964d-ed183d7691d7','e0fc2763-1186-4b5a-9866-2bd9ff86f55d');
INSERT INTO public.ao_home_plan_settings(property_id,automated) VALUES ('e0fc2763-1186-4b5a-9866-2bd9ff86f55d',true);
INSERT INTO public.ao_library_cards(code,title,lane,stage_window,status,version,updated_by,updated_at) VALUES
 ('A31','Attend the handoff meeting and review what carries into go-live','launch','onboarding_launch','released',4,'98bd6696-4018-4965-b645-0471c5ae3925','2026-11-06 18:12:19.183343+00'),
 ('A33','Attend the first confirmed booking meeting','triggered','operations','released',3,'98bd6696-4018-4965-b645-0471c5ae3925','2026-11-04 00:44:45.994129+00'),
 ('O01','Ordinary card','flexible','anytime','released',1,NULL,now());
INSERT INTO public.owner_reviews(id,program_id,property_id,phase,stage,title,status,source_type,owner_action_type,task_type)
 SELECT '30000000-0000-4000-8000-000000000001',op.id,op.property_id,'onboarding','operations','Attend the first confirmed booking meeting','prepared','onboarding','participate','property_specific' FROM public.owner_programs op;
INSERT INTO public.ao_home_plan_cards(property_id,program_id,card_id,card_version,join_outcome,owner_review_id)
 SELECT op.property_id,op.id,c.id,c.version,'skipped_passed',NULL FROM public.owner_programs op JOIN public.ao_library_cards c ON c.code='A31';
INSERT INTO public.ao_home_plan_cards(property_id,program_id,card_id,card_version,join_outcome,owner_review_id)
 SELECT op.property_id,op.id,c.id,c.version,'locked','30000000-0000-4000-8000-000000000001' FROM public.owner_programs op JOIN public.ao_library_cards c ON c.code='A33';
