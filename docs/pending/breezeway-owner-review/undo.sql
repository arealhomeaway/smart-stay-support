-- UNDO ONLY after Emily explicitly asks to undo breezeway-owner-review.
-- This drops the new review history and publications. Take and verify a backup first.
-- Restore the exact live functions captured before apply, before removing their new dependencies.

CREATE OR REPLACE FUNCTION public.complete_onboarding_from_breezeway(_link_id uuid, _breezeway_task_id bigint, _property_id uuid, _status text, _task_updated_at timestamp with time zone, _property_updated_at timestamp with time zone, _project_updated_at timestamp with time zone, _breezeway_updated_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE link breezeway_outbound_tasks%ROWTYPE; task onboarding_tasks%ROWTYPE;
 home properties%ROWTYPE; project onboarding_projects%ROWTYPE; capture jsonb;
BEGIN
 IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Integration access required.'; END IF;
 IF lower(coalesce(_status,'')) NOT IN ('finished','approved','closed','completed','complete') THEN RETURN false; END IF;
 -- Same home-first lock order as canonical handoff/readiness, then Tasks and outbound records.
 SELECT * INTO project FROM onboarding_projects WHERE property_id=_property_id AND status<>'cancelled' FOR UPDATE;
 SELECT * INTO home FROM properties WHERE id=_property_id AND archived_at IS NULL FOR UPDATE;
 IF project.id IS NULL OR home.id IS NULL THEN RETURN false; END IF;
 PERFORM id FROM onboarding_tasks WHERE property_id=_property_id AND archived_at IS NULL ORDER BY id FOR UPDATE;
 SELECT * INTO link FROM breezeway_outbound_tasks WHERE id=_link_id AND source_type='onboarding_task'
  AND breezeway_task_id=_breezeway_task_id AND property_id=_property_id FOR UPDATE;
 IF link.id IS NULL OR link.onboarding_task_id IS NULL THEN RETURN false; END IF;
 IF home.breezeway_property_id IS DISTINCT FROM link.breezeway_home_id OR home.breezeway_mapping_state::text IS DISTINCT FROM 'verified' THEN RETURN false; END IF;
 SELECT * INTO task FROM onboarding_tasks WHERE id=link.onboarding_task_id AND property_id=_property_id AND archived_at IS NULL;
 IF task.id IS NULL OR task.status IN ('complete','carryover') OR task.completed_at IS NOT NULL THEN RETURN false; END IF;
 IF task.updated_at IS DISTINCT FROM _task_updated_at OR home.updated_at IS DISTINCT FROM _property_updated_at
  OR project.updated_at IS DISTINCT FROM _project_updated_at THEN RETURN false; END IF;
 IF project.completed_at IS NOT NULL OR home.handoff_accepted_at IS NOT NULL OR home.lifecycle_status IN ('handoff_requested','active_operations')
  OR private.onboarding_work_locked(ARRAY[_property_id]) THEN RETURN false; END IF;
 IF coalesce(task.blocker,'')<>'' /* Nov 22 (O7, O8 changed): no proof check */
  OR (task.requires_owner_approval AND task.owner_approval_status IS DISTINCT FROM 'approved') THEN RETURN false; END IF;
 SELECT new_value::jsonb INTO capture FROM onboarding_project_events WHERE project_id=project.id AND kind='stage_capture:'||task.stage
  ORDER BY (new_value::jsonb->>'revision')::integer DESC LIMIT 1;
 IF capture->>'status' IN ('complete','awaiting_review') THEN RETURN false; END IF;
 UPDATE onboarding_tasks SET status='complete',completed_at=now(),completed_by=NULL WHERE id=task.id;
 INSERT INTO audit_log(actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
 VALUES('Breezeway','onboarding_task_completed_in_breezeway','onboarding_task',task.id,task.title,'Completed in Breezeway',
  jsonb_build_object('status',task.status),jsonb_build_object('status','complete','breezeway_task_id',_breezeway_task_id,'breezeway_updated_at',_breezeway_updated_at));
 INSERT INTO onboarding_notes(property_id,task_id,body,is_demo)
 VALUES(_property_id,task.id,'Completed in Breezeway',coalesce(task.is_demo,false));
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.complete_task_on_work_order_created(_outbound_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  o record; t record; r jsonb; done int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  SELECT * INTO o FROM public.breezeway_outbound_tasks WHERE id = _outbound_id FOR UPDATE;
  IF NOT FOUND OR o.source_type <> 'onboarding_task' THEN RAISE EXCEPTION 'That work order is not on an onboarding Task.'; END IF;
  IF o.breezeway_task_id IS NULL OR o.status NOT IN ('created','synced') THEN
    RAISE EXCEPTION 'The work order is not created in Breezeway yet.';
  END IF;
  IF o.created_by IS DISTINCT FROM uid AND NOT public.is_onboarding_director(uid) AND NOT public.has_role(uid, 'admin') THEN
    RAISE EXCEPTION 'Only the person who sent this work order can do this.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.onboarding_task_work_order_watch WHERE outbound_id = _outbound_id) THEN
    RETURN jsonb_build_object('completed', 0, 'already', true, 'held', '[]'::jsonb);
  END IF;
  SELECT id, status, is_demo INTO t FROM public.onboarding_tasks WHERE id = o.onboarding_task_id;
  IF t.status = 'complete' THEN
    RETURN jsonb_build_object('completed', 0, 'already', true, 'held', '[]'::jsonb);
  END IF;
  r := public.bulk_complete_onboarding_tasks(
    o.property_id, ARRAY[o.onboarding_task_id],
    'Breezeway work order ' || o.breezeway_task_id || ' created.',
    NULL, NULL, false);
  done := COALESCE((r->>'completed')::int, 0);
  IF done > 0 THEN
    INSERT INTO public.onboarding_task_work_order_watch(outbound_id, task_id, property_id, breezeway_task_id, completed_by, is_demo)
    VALUES (o.id, o.onboarding_task_id, o.property_id, o.breezeway_task_id, uid, COALESCE(t.is_demo, false));
  END IF;
  RETURN jsonb_build_object('completed', done, 'already', false, 'held', COALESCE(r->'held', '[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.save_onboarding_task_breezeway(_task_id uuid, _tentative_date date, _assignee_choice text, _breezeway_person_id bigint, _breezeway_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _task public.onboarding_tasks%ROWTYPE;
  _project public.onboarding_projects%ROWTYPE;
  _prior public.onboarding_task_breezeway_links%ROWTYPE;
  _had_prior boolean;
  _ref text := btrim(COALESCE(_breezeway_ref, ''));
  _bz_id bigint;
  _bz_url text;
  _name text;
  _other text;
  _saved public.onboarding_task_breezeway_links%ROWTYPE;
BEGIN
  IF _actor IS NULL OR NOT COALESCE(private.is_onboarding_staff(_actor), false) THEN
    RAISE EXCEPTION 'Onboarding staff access is required.';
  END IF;
  SELECT * INTO _task FROM public.onboarding_tasks WHERE id = _task_id FOR UPDATE;
  IF NOT FOUND OR _task.archived_at IS NOT NULL THEN RAISE EXCEPTION 'That task is not available.'; END IF;
  IF _task.title !~* '^\s*(draft\s+)?work order\s*:' THEN
    RAISE EXCEPTION 'Only Work order tasks carry a Breezeway work order.';
  END IF;
  IF private.onboarding_work_locked(ARRAY[_task.property_id]) THEN
    RAISE EXCEPTION 'Operations has this home, so onboarding tasks are locked.';
  END IF;
  SELECT * INTO _project FROM public.onboarding_projects
    WHERE property_id = _task.property_id AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 1;
  IF NOT COALESCE(private.is_supervisor(_actor) OR public.is_onboarding_director(_actor)
                  OR _project.project_manager = _actor OR _project.director = _actor
                  OR _task.assigned_to = _actor, false) THEN
    RAISE EXCEPTION 'This work is not assigned to you or a project you lead.';
  END IF;

  IF _assignee_choice IS NOT NULL AND _assignee_choice NOT IN ('unassigned', 'person') THEN
    RAISE EXCEPTION 'Choose a Breezeway person or Leave unassigned.';
  END IF;
  IF _assignee_choice = 'person' THEN
    SELECT btrim(concat_ws(' ', first_name, last_name)) INTO _name FROM public.breezeway_people
      WHERE breezeway_person_id = _breezeway_person_id AND active AND NOT COALESCE(is_integration_identity, false);
    IF _name IS NULL THEN RAISE EXCEPTION 'That person is not active in Breezeway.'; END IF;
  ELSE
    _breezeway_person_id := NULL;
  END IF;

  IF _ref <> '' THEN
    IF _ref ~ '^#?[0-9]{1,15}$' THEN
      _bz_id := replace(_ref, '#', '')::bigint;
    ELSIF _ref ~* '^https://app\.breezeway\.io/\S*?\mtasks?/[0-9]{1,15}' THEN
      _bz_id := substring(_ref from '(?i)tasks?/([0-9]{1,15})')::bigint;
      _bz_url := _ref;
    ELSE
      RAISE EXCEPTION 'Paste the Breezeway task number, or its link from app.breezeway.io.';
    END IF;
    SELECT t.title INTO _other FROM public.onboarding_task_breezeway_links l
      JOIN public.onboarding_tasks t ON t.id = l.task_id
      WHERE l.breezeway_task_id = _bz_id AND l.task_id <> _task_id;
    IF _other IS NOT NULL THEN RAISE EXCEPTION 'That Breezeway task is already linked to %.', _other; END IF;
  END IF;

  SELECT * INTO _prior FROM public.onboarding_task_breezeway_links WHERE task_id = _task_id FOR UPDATE;
  _had_prior := FOUND;
  INSERT INTO public.onboarding_task_breezeway_links AS l(
    task_id, property_id, tentative_date, assignee_choice, breezeway_person_id, assignee_name,
    breezeway_task_id, breezeway_url, is_demo, created_by, updated_by)
  VALUES (_task_id, _task.property_id, _tentative_date, _assignee_choice, _breezeway_person_id, _name,
          _bz_id, _bz_url, COALESCE(_task.is_demo, false), _actor, _actor)
  ON CONFLICT (task_id) DO UPDATE SET
    tentative_date = EXCLUDED.tentative_date,
    assignee_choice = EXCLUDED.assignee_choice,
    breezeway_person_id = EXCLUDED.breezeway_person_id,
    assignee_name = EXCLUDED.assignee_name,
    breezeway_task_id = EXCLUDED.breezeway_task_id,
    breezeway_url = EXCLUDED.breezeway_url,
    updated_by = _actor,
    updated_at = now()
  RETURNING * INTO _saved;

  INSERT INTO public.onboarding_task_breezeway_events(task_id, property_id, actor, before_value, after_value, is_demo)
  VALUES (_task_id, _task.property_id, _actor,
          CASE WHEN _had_prior THEN jsonb_build_object(
            'tentative_date', _prior.tentative_date, 'assignee_choice', _prior.assignee_choice,
            'breezeway_person_id', _prior.breezeway_person_id, 'assignee_name', _prior.assignee_name,
            'breezeway_task_id', _prior.breezeway_task_id, 'breezeway_url', _prior.breezeway_url) END,
          jsonb_build_object(
            'tentative_date', _saved.tentative_date, 'assignee_choice', _saved.assignee_choice,
            'breezeway_person_id', _saved.breezeway_person_id, 'assignee_name', _saved.assignee_name,
            'breezeway_task_id', _saved.breezeway_task_id, 'breezeway_url', _saved.breezeway_url),
          COALESCE(_task.is_demo, false));

  RETURN to_jsonb(_saved);
END $function$;

CREATE OR REPLACE FUNCTION public.owner_home_work_orders(_program_id uuid, _property_ids uuid[], _preview boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
WITH visible AS (SELECT property_id FROM private.owner_current_properties(_program_id,_property_ids,_preview)), orders AS (
 SELECT w.id,w.property_id,w.linked_ticket_id,CASE WHEN w.status IN ('Created','In Progress','Finished','Approved','Closed','Deleted') THEN w.status ELSE 'Unknown' END AS status,w.scheduled_date,w.created_at,w.finished_at
 FROM visible v JOIN public.owner_programs p ON p.id=_program_id JOIN public.breezeway_work_orders w ON w.property_id=v.property_id AND w.department='maintenance' WHERE w.status<>'Deleted'
), docs AS (
 SELECT d.id AS document_id,left(coalesce(d.original_filename,d.title,'File'),300) AS name,d.property_id,t.id AS ticket_id
 FROM visible v JOIN public.owner_programs p ON p.id=_program_id JOIN public.tickets t ON t.property_id=v.property_id AND t.is_demo=p.is_demo
 JOIN public.documents d ON d.entity_type='ticket' AND d.entity_id=t.id AND d.property_id=t.property_id AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id AND d.is_demo=p.is_demo
 WHERE d.visibility='owner_shared' AND d.upload_status='stored' AND d.deleted_at IS NULL AND d.archived_at IS NULL AND (_preview OR public.owner_document_access(d.id,auth.uid()))
)
SELECT jsonb_build_object('orders',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.scheduled_date DESC NULLS LAST,o.created_at DESC,o.id) FROM orders o),'[]'::jsonb),'ticketDocuments',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.document_id) FROM docs d),'[]'::jsonb)) $function$;

DROP TRIGGER IF EXISTS new_breezeway_review_completion_guard ON public.onboarding_tasks;
DROP FUNCTION IF EXISTS private.guard_new_breezeway_review_completion();
DROP TRIGGER IF EXISTS breezeway_review_events_append_only ON public.breezeway_review_events;
DROP TRIGGER IF EXISTS breezeway_answers_immutable ON public.breezeway_requirement_answers;
DROP TRIGGER IF EXISTS breezeway_answer_photos_immutable ON public.breezeway_requirement_photos;
DROP FUNCTION IF EXISTS public.mark_breezeway_review_read(uuid);
DROP FUNCTION IF EXISTS public.finalize_breezeway_review(uuid,uuid);
DROP FUNCTION IF EXISTS public.settle_breezeway_review_attempt(uuid,uuid,text,text);
DROP FUNCTION IF EXISTS public.reserve_breezeway_review_action(uuid,uuid,text,jsonb);
DROP FUNCTION IF EXISTS public.save_breezeway_requirement_mapping(jsonb);
DROP FUNCTION IF EXISTS public.breezeway_review_queue(jsonb);
DROP FUNCTION IF EXISTS public.breezeway_mapping_requirements();
DROP FUNCTION IF EXISTS public.capture_breezeway_requirements(jsonb);
DROP FUNCTION IF EXISTS public.breezeway_review_scopes();
DROP FUNCTION IF EXISTS public.breezeway_review_scopes_for(uuid);
DROP FUNCTION IF EXISTS private.breezeway_mappable_item(text);
DROP FUNCTION IF EXISTS private.block_breezeway_review_history();
DROP TABLE IF EXISTS public.breezeway_review_events;
DROP TABLE IF EXISTS public.breezeway_review_attempts;
DROP TABLE IF EXISTS public.breezeway_owner_publications;
DROP TABLE IF EXISTS public.breezeway_work_order_reviews;
DROP TABLE IF EXISTS public.breezeway_requirement_photos;
DROP TABLE IF EXISTS public.breezeway_requirement_answers;
DROP TABLE IF EXISTS public.breezeway_requirement_captures;
DROP TABLE IF EXISTS public.breezeway_requirement_mappings;
ALTER TABLE public.onboarding_task_breezeway_links
  DROP COLUMN IF EXISTS review_reopened_at,
  DROP COLUMN IF EXISTS review_reopen_reason,
  DROP COLUMN IF EXISTS requires_breezeway_review;
