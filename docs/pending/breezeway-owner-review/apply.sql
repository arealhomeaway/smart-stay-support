-- Breezeway review and approved homeowner details.
-- Stage only. Apply only after: Approved: apply breezeway-owner-review
-- Additive capture/review/publication storage. No historical capture, backfill or external write.

CREATE TABLE public.breezeway_requirement_captures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL REFERENCES public.breezeway_work_orders(id),
  breezeway_task_id bigint NOT NULL,
  property_id uuid NOT NULL REFERENCES public.properties(id),
  template_key text NOT NULL,
  source_updated_at timestamptz,
  source_version text NOT NULL,
  response_fingerprint text NOT NULL,
  status text NOT NULL DEFAULT 'captured' CHECK (status IN ('captured','unresolved')),
  captured_by uuid,
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (breezeway_task_id, source_version)
);
CREATE INDEX breezeway_captures_work_order ON public.breezeway_requirement_captures(work_order_id, captured_at DESC, id);
CREATE INDEX breezeway_captures_property ON public.breezeway_requirement_captures(property_id, captured_at DESC, id);
GRANT ALL ON public.breezeway_requirement_captures TO service_role;
ALTER TABLE public.breezeway_requirement_captures ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.breezeway_requirement_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  capture_id uuid NOT NULL REFERENCES public.breezeway_requirement_captures(id),
  position integer NOT NULL,
  external_requirement_id text,
  section_name text NOT NULL,
  action_text text NOT NULL,
  requirement_type text NOT NULL,
  occurrence integer NOT NULL CHECK (occurrence > 0),
  home_element_name text,
  response_present boolean NOT NULL,
  response_text text,
  note_present boolean NOT NULL,
  note_text text,
  photo_required boolean NOT NULL DEFAULT false,
  UNIQUE (capture_id, position),
  UNIQUE (capture_id, section_name, action_text, requirement_type, occurrence)
);
CREATE INDEX breezeway_answers_capture ON public.breezeway_requirement_answers(capture_id, position);
GRANT ALL ON public.breezeway_requirement_answers TO service_role;
ALTER TABLE public.breezeway_requirement_answers ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.breezeway_requirement_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id uuid NOT NULL REFERENCES public.breezeway_requirement_answers(id),
  position integer NOT NULL,
  url text NOT NULL,
  report_eligible boolean NOT NULL DEFAULT false,
  UNIQUE (answer_id, position)
);
CREATE INDEX breezeway_requirement_photos_answer ON public.breezeway_requirement_photos(answer_id, position);
GRANT ALL ON public.breezeway_requirement_photos TO service_role;
ALTER TABLE public.breezeway_requirement_photos ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.breezeway_requirement_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lineage_id uuid NOT NULL DEFAULT gen_random_uuid(),
  version integer NOT NULL CHECK (version > 0),
  template_key text NOT NULL,
  section_name text NOT NULL,
  action_text text NOT NULL,
  requirement_type text NOT NULL,
  occurrence integer NOT NULL CHECK (occurrence > 0),
  destination_item_key text NOT NULL,
  owner_visible boolean NOT NULL DEFAULT false,
  current boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  superseded_at timestamptz,
  UNIQUE (lineage_id, version)
);
CREATE UNIQUE INDEX breezeway_one_current_mapping ON public.breezeway_requirement_mappings
  (template_key, section_name, action_text, requirement_type, occurrence) WHERE current;
CREATE INDEX breezeway_mappings_destination ON public.breezeway_requirement_mappings(destination_item_key) WHERE current;
GRANT ALL ON public.breezeway_requirement_mappings TO service_role;
ALTER TABLE public.breezeway_requirement_mappings ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.breezeway_work_order_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  capture_id uuid NOT NULL UNIQUE REFERENCES public.breezeway_requirement_captures(id),
  work_order_id uuid NOT NULL REFERENCES public.breezeway_work_orders(id),
  property_id uuid NOT NULL REFERENCES public.properties(id),
  department_scope text NOT NULL CHECK (department_scope IN ('onboarding','operations')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','sent_back')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_comment text,
  completed_task_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX breezeway_reviews_queue ON public.breezeway_work_order_reviews(department_scope, status, created_at DESC, id);
CREATE INDEX breezeway_reviews_property ON public.breezeway_work_order_reviews(property_id, created_at DESC, id);
CREATE INDEX breezeway_reviews_work_order ON public.breezeway_work_order_reviews(work_order_id, created_at DESC, id);
GRANT ALL ON public.breezeway_work_order_reviews TO service_role;
ALTER TABLE public.breezeway_work_order_reviews ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.breezeway_review_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.breezeway_work_order_reviews(id),
  action text NOT NULL CHECK (action IN ('approve','send_back')),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','external_succeeded','uncertain','failed','needs_review','finalized')),
  selection jsonb NOT NULL,
  expected_property_updated_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  error_message text
);
CREATE INDEX breezeway_review_attempts_review ON public.breezeway_review_attempts(review_id, created_at DESC, id);
CREATE INDEX breezeway_review_attempts_active ON public.breezeway_review_attempts(review_id, action, status) WHERE status IN ('reserved','external_succeeded','uncertain','needs_review');
GRANT ALL ON public.breezeway_review_attempts TO service_role;
ALTER TABLE public.breezeway_review_attempts ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.breezeway_owner_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL UNIQUE REFERENCES public.breezeway_work_order_reviews(id),
  work_order_id uuid NOT NULL REFERENCES public.breezeway_work_orders(id),
  property_id uuid NOT NULL REFERENCES public.properties(id),
  task_name text NOT NULL,
  work_type text NOT NULL CHECK (work_type IN ('maintenance','inspection','cleaning')),
  scheduled_date date,
  completed_at timestamptz,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(answers) = 'array'),
  photos jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(photos) = 'array'),
  published_by uuid NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX breezeway_owner_publications_order ON public.breezeway_owner_publications(work_order_id, published_at DESC, id);
CREATE INDEX breezeway_owner_publications_property ON public.breezeway_owner_publications(property_id, published_at DESC, id);
GRANT ALL ON public.breezeway_owner_publications TO service_role;
ALTER TABLE public.breezeway_owner_publications ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.breezeway_review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid REFERENCES public.breezeway_work_order_reviews(id),
  mapping_id uuid REFERENCES public.breezeway_requirement_mappings(id),
  actor_id uuid,
  event_type text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX breezeway_review_events_review ON public.breezeway_review_events(review_id, created_at DESC, id);
CREATE INDEX breezeway_review_events_mapping ON public.breezeway_review_events(mapping_id);
GRANT ALL ON public.breezeway_review_events TO service_role;
ALTER TABLE public.breezeway_review_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.block_breezeway_review_history() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'Breezeway review history is kept as recorded.'; END $$;
CREATE TRIGGER breezeway_review_events_append_only BEFORE UPDATE OR DELETE ON public.breezeway_review_events
FOR EACH ROW EXECUTE FUNCTION private.block_breezeway_review_history();
CREATE TRIGGER breezeway_answers_immutable BEFORE UPDATE OR DELETE ON public.breezeway_requirement_answers
FOR EACH ROW EXECUTE FUNCTION private.block_breezeway_review_history();
CREATE TRIGGER breezeway_answer_photos_immutable BEFORE UPDATE OR DELETE ON public.breezeway_requirement_photos
FOR EACH ROW EXECUTE FUNCTION private.block_breezeway_review_history();

ALTER TABLE public.onboarding_task_breezeway_links
  ADD COLUMN IF NOT EXISTS requires_breezeway_review boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_reopen_reason text,
  ADD COLUMN IF NOT EXISTS review_reopened_at timestamptz;
COMMENT ON COLUMN public.onboarding_task_breezeway_links.requires_breezeway_review IS
  'New links only: approval-only Task completion; existing links remain false.';

CREATE OR REPLACE FUNCTION private.guard_new_breezeway_review_completion() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status='complete' AND OLD.status IS DISTINCT FROM 'complete'
    AND EXISTS (SELECT 1 FROM public.onboarding_task_breezeway_links l WHERE l.task_id=NEW.id AND l.requires_breezeway_review)
    AND coalesce(current_setting('private.breezeway_review_approved',true),'')<>'true' THEN
    RAISE EXCEPTION 'Approve the completed Breezeway work before completing this Task.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER new_breezeway_review_completion_guard
BEFORE UPDATE OF status,completed_at ON public.onboarding_tasks
FOR EACH ROW EXECUTE FUNCTION private.guard_new_breezeway_review_completion();

CREATE OR REPLACE FUNCTION public.breezeway_review_scopes_for(_actor_id uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private AS $$
  SELECT CASE
    WHEN _actor_id IS NULL THEN '{}'::text[]
    WHEN public.has_role(_actor_id, 'admin') OR public.is_director(_actor_id) THEN ARRAY['onboarding','operations']
    WHEN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor_id AND role = 'onboarding') THEN ARRAY['onboarding']
    WHEN public.has_role(_actor_id,'tech') THEN ARRAY['operations']
    WHEN public.has_role(_actor_id,'manager') AND (public.holds_functional_role(_actor_id,'ops_supervisor') OR NOT private.is_accounting(_actor_id)) THEN ARRAY['operations']
    WHEN public.is_onboarding_staff(_actor_id) THEN ARRAY['onboarding']
    ELSE '{}'::text[] END;
$$;
REVOKE ALL ON FUNCTION public.breezeway_review_scopes_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.breezeway_review_scopes_for(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.breezeway_review_scopes() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.breezeway_review_scopes_for(auth.uid());
$$;
REVOKE ALL ON FUNCTION public.breezeway_review_scopes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.breezeway_review_scopes() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.breezeway_mappable_item(_key text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _key = ANY (ARRAY[
    'nickname','listing_alias','bedrooms','bathrooms','living_area_sqft','year_built','max_guests','parking',
    'lock_brand','key_storage','emergency_key_access','garage_remote','mailbox_number','cluster_mailbox',
    'cluster_mailbox_location','supply_storage','supply_box_location','fireplace_present','fireplace_type',
    'fireplace_model','gas_switch','gas_switch_location','fireplace_instructions','interior_paint','grill',
    'workstation','tv_specs','tv_locations','furniture_package','furniture_warranty','wifi_ssid','wifi_split',
    'router_location','yale_module','yale_calibration','builder_warranty','builder_warranty_expires',
    'builder_warranty_claim','alarm','security_cameras','camera_battery','monitoring_plan','monitoring_expires',
    'smoke_brand','smoke_notes','smoke_expires','smoke_power','smoke_battery','smoke_batteries_changed',
    'co_installed','co_location','breaker_box','water_indoor','water_outdoor','sprinkler_brand',
    'sprinkler_location','sprinkler_status','sprinkler_season','fridge_filter_5yr','fridge_filter',
    'storm_shelter','pool_present','pool_heated','pool_heater','pool_season','pool_service','hot_tub_panel',
    'neighborhood','hoa_present','hoa_notes','amenities','amenities_access','strict_trash','trash_day',
    'recycling_cart','recycling_day','holiday_trash','trash_carts','trash_valet','mowing','mowing_day','air_filters'
  ]);
$$;

CREATE OR REPLACE FUNCTION public.capture_breezeway_requirements(_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  w public.breezeway_work_orders%ROWTYPE;
  existing public.breezeway_requirement_captures%ROWTYPE;
  latest public.breezeway_requirement_captures%ROWTYPE;
  capture public.breezeway_requirement_captures%ROWTYPE;
  answer jsonb; photo jsonb; answer_id uuid; version text; scope text;
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Integration access required.'; END IF;
  SELECT * INTO w FROM public.breezeway_work_orders WHERE id = (_input->>'workOrderId')::uuid;
  IF w.id IS NULL OR w.property_id IS DISTINCT FROM (_input->>'propertyId')::uuid
     OR w.breezeway_task_id IS DISTINCT FROM (_input->>'taskId')::bigint THEN RAISE EXCEPTION 'Work order identity does not match.'; END IF;
  IF w.finished_at IS NULL AND lower(coalesce(w.stage,w.status,'')) NOT IN ('finished','approved','closed','completed','complete') THEN
    RAISE EXCEPTION 'Checklist answers are captured only after completion.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.properties WHERE id=w.property_id AND archived_at IS NULL AND breezeway_mapping_state='verified') THEN
    RAISE EXCEPTION 'The property is not verified.';
  END IF;
  version := coalesce(nullif(_input->>'sourceVersion',''), 'fingerprint:' || (_input->>'fingerprint'));
  SELECT * INTO existing FROM public.breezeway_requirement_captures
    WHERE breezeway_task_id=w.breezeway_task_id AND source_version=version;
  IF existing.id IS NOT NULL THEN
    IF existing.response_fingerprint IS DISTINCT FROM _input->>'fingerprint' THEN
      INSERT INTO public.breezeway_requirement_captures(work_order_id,breezeway_task_id,property_id,template_key,source_updated_at,source_version,response_fingerprint,status,captured_by)
      VALUES (w.id,w.breezeway_task_id,w.property_id,_input->>'templateKey',nullif(_input->>'sourceUpdatedAt','')::timestamptz,
        version || ':unresolved:' || left(_input->>'fingerprint',12),_input->>'fingerprint','unresolved',nullif(_input->>'capturedBy','')::uuid)
      ON CONFLICT DO NOTHING RETURNING * INTO capture;
      RETURN jsonb_build_object('status','unresolved','captureId',capture.id);
    END IF;
    RETURN jsonb_build_object('status',existing.status,'captureId',existing.id,'already',true);
  END IF;
  SELECT * INTO latest FROM public.breezeway_requirement_captures WHERE breezeway_task_id=w.breezeway_task_id
    AND source_updated_at IS NOT NULL ORDER BY source_updated_at DESC, captured_at DESC LIMIT 1;
  IF latest.id IS NOT NULL AND nullif(_input->>'sourceUpdatedAt','')::timestamptz < latest.source_updated_at THEN
    RETURN jsonb_build_object('status','stale','captureId',latest.id);
  END IF;
  INSERT INTO public.breezeway_requirement_captures(work_order_id,breezeway_task_id,property_id,template_key,source_updated_at,source_version,response_fingerprint,captured_by)
  VALUES (w.id,w.breezeway_task_id,w.property_id,_input->>'templateKey',nullif(_input->>'sourceUpdatedAt','')::timestamptz,
    version,_input->>'fingerprint',nullif(_input->>'capturedBy','')::uuid) RETURNING * INTO capture;
  FOR answer IN SELECT * FROM jsonb_array_elements(_input->'answers') LOOP
    INSERT INTO public.breezeway_requirement_answers(capture_id,position,external_requirement_id,section_name,action_text,requirement_type,occurrence,home_element_name,response_present,response_text,note_present,note_text,photo_required)
    VALUES (capture.id,(answer->>'position')::integer,answer->>'externalRequirementId',answer->>'sectionName',answer->>'actionText',answer->>'requirementType',
      (answer->>'occurrence')::integer,answer->>'homeElementName',coalesce((answer->>'responsePresent')::boolean,false),answer->>'responseText',
      coalesce((answer->>'notePresent')::boolean,false),answer->>'noteText',coalesce((answer->>'photoRequired')::boolean,false)) RETURNING id INTO answer_id;
    FOR photo IN SELECT * FROM jsonb_array_elements(answer->'photos') LOOP
      INSERT INTO public.breezeway_requirement_photos(answer_id,position,url,report_eligible)
      VALUES (answer_id,(photo->>'position')::integer,photo->>'url',coalesce((photo->>'reportEligible')::boolean,false));
    END LOOP;
  END LOOP;
  scope := CASE WHEN EXISTS (SELECT 1 FROM public.onboarding_task_breezeway_links WHERE breezeway_task_id=w.breezeway_task_id)
    OR EXISTS (SELECT 1 FROM public.properties WHERE id=w.property_id AND lifecycle_status NOT IN ('active_operations')) THEN 'onboarding' ELSE 'operations' END;
  INSERT INTO public.breezeway_work_order_reviews(capture_id,work_order_id,property_id,department_scope)
  VALUES (capture.id,w.id,w.property_id,scope);
  RETURN jsonb_build_object('status','captured','captureId',capture.id,'answers',jsonb_array_length(_input->'answers'));
END $$;
REVOKE ALL ON FUNCTION public.capture_breezeway_requirements(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.capture_breezeway_requirements(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.breezeway_mapping_requirements() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(row_to_json(x) ORDER BY x."latestCapturedAt" DESC, x."templateKey", x."sectionName", x."actionText", x.occurrence), '[]'::jsonb)
  FROM (
    SELECT c.template_key AS "templateKey",a.section_name AS "sectionName",a.action_text AS "actionText",
      a.requirement_type AS "requirementType",a.occurrence,count(*)::int AS "answerCount",max(c.captured_at) AS "latestCapturedAt"
    FROM public.breezeway_requirement_answers a JOIN public.breezeway_requirement_captures c ON c.id=a.capture_id
    WHERE c.status='captured'
    GROUP BY c.template_key,a.section_name,a.action_text,a.requirement_type,a.occurrence LIMIT 500
  ) x;
$$;
REVOKE ALL ON FUNCTION public.breezeway_mapping_requirements() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.breezeway_mapping_requirements() TO service_role;

CREATE OR REPLACE FUNCTION public.breezeway_review_queue(_filters jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  scopes text[] := public.breezeway_review_scopes(); requested text := nullif(_filters->>'scope','');
  status_filter text := coalesce(nullif(_filters->>'status',''),'pending'); attention text := coalesce(nullif(_filters->>'attention',''),'all');
  property_filter uuid := nullif(_filters->>'propertyId','')::uuid; vendor text := nullif(_filters->>'vendor','');
  page integer := greatest(1,coalesce((_filters->>'page')::integer,1)); total integer;
BEGIN
  IF cardinality(scopes)=0 THEN RAISE EXCEPTION 'You cannot view Breezeway reviews.'; END IF;
  IF requested IS NOT NULL AND requested<>'all' AND NOT requested=ANY(scopes) THEN RAISE EXCEPTION 'That department is not available to you.'; END IF;
  DROP TABLE IF EXISTS pg_temp.breezeway_queue_page;
  CREATE TEMPORARY TABLE breezeway_queue_page ON COMMIT DROP AS
  SELECT r.id,r.department_scope,r.status,r.created_at,w.id work_order_id,w.breezeway_task_id,w.name,w.department,w.needs_attention,w.assignees,w.scheduled_date,w.finished_at,p.id property_id,p.name property_name,
    (SELECT count(*)::int FROM public.breezeway_requirement_answers a WHERE a.capture_id=r.capture_id) answer_count
  FROM public.breezeway_work_order_reviews r JOIN public.breezeway_work_orders w ON w.id=r.work_order_id JOIN public.properties p ON p.id=r.property_id
  WHERE r.department_scope=ANY(scopes) AND (requested IS NULL OR requested='all' OR r.department_scope=requested)
    AND (status_filter='all' OR r.status=status_filter) AND (property_filter IS NULL OR r.property_id=property_filter)
    AND (attention='all' OR w.needs_attention=(attention='yes'))
    AND (vendor IS NULL OR w.assignees::text ILIKE '%'||vendor||'%');
  SELECT count(*) INTO total FROM breezeway_queue_page;
  RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(jsonb_build_object('reviewId',q.id,'workOrderId',q.work_order_id,'taskId',q.breezeway_task_id,
    'taskName',q.name,'department',q.department,'scope',q.department_scope,'propertyId',q.property_id,'propertyName',q.property_name,'status',q.status,
    'needsAttention',q.needs_attention,'assignees',coalesce((SELECT jsonb_agg(a->>'name') FROM jsonb_array_elements(q.assignees) a),'[]'::jsonb),
    'scheduledDate',q.scheduled_date,'finishedAt',q.finished_at,'capturedAt',q.created_at,'answerCount',q.answer_count) ORDER BY q.finished_at DESC NULLS LAST,q.created_at DESC,q.id)
    FROM (SELECT * FROM breezeway_queue_page ORDER BY finished_at DESC NULLS LAST,created_at DESC,id OFFSET (page-1)*25 LIMIT 25) q),'[]'::jsonb),
    'total',total,'canSeeBoth',cardinality(scopes)=2,'allowedScopes',to_jsonb(scopes),
    'properties',coalesce((SELECT jsonb_agg(jsonb_build_object('id',property_id,'name',property_name) ORDER BY property_name) FROM (SELECT DISTINCT property_id,property_name FROM breezeway_queue_page) x),'[]'::jsonb));
  DROP TABLE IF EXISTS breezeway_queue_page;
END $$;
REVOKE ALL ON FUNCTION public.breezeway_review_queue(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.breezeway_review_queue(jsonb) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.save_breezeway_requirement_mapping(_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid(); f jsonb := _input->'fingerprint'; prior public.breezeway_requirement_mappings%ROWTYPE;
  saved public.breezeway_requirement_mappings%ROWTYPE; expected integer := coalesce((_input->>'expectedVersion')::integer,0);
BEGIN
  IF uid IS NULL OR NOT public.has_role(uid,'admin') THEN RAISE EXCEPTION 'Only an Admin can map checklist answers.'; END IF;
  IF NOT private.breezeway_mappable_item(_input->>'destinationItemKey') THEN RAISE EXCEPTION 'That property field cannot be mapped.'; END IF;
  IF nullif(btrim(f->>'templateKey'),'') IS NULL OR nullif(btrim(f->>'sectionName'),'') IS NULL
     OR nullif(btrim(f->>'actionText'),'') IS NULL OR nullif(btrim(f->>'requirementType'),'') IS NULL
     OR coalesce((f->>'occurrence')::integer,0) < 1 THEN RAISE EXCEPTION 'The checklist item is incomplete.'; END IF;
  SELECT * INTO prior FROM public.breezeway_requirement_mappings m WHERE m.current
    AND m.template_key=f->>'templateKey' AND m.section_name=f->>'sectionName' AND m.action_text=f->>'actionText'
    AND m.requirement_type=f->>'requirementType' AND m.occurrence=(f->>'occurrence')::integer FOR UPDATE;
  IF coalesce(prior.version,0) <> expected THEN RAISE EXCEPTION 'This mapping changed. Refresh before saving.'; END IF;
  IF prior.id IS NOT NULL THEN UPDATE public.breezeway_requirement_mappings SET current=false,superseded_at=now() WHERE id=prior.id; END IF;
  INSERT INTO public.breezeway_requirement_mappings(lineage_id,version,template_key,section_name,action_text,requirement_type,occurrence,destination_item_key,owner_visible,created_by)
  VALUES (coalesce(prior.lineage_id,gen_random_uuid()),expected+1,f->>'templateKey',f->>'sectionName',f->>'actionText',f->>'requirementType',
    (f->>'occurrence')::integer,_input->>'destinationItemKey',coalesce((_input->>'ownerVisible')::boolean,false),uid) RETURNING * INTO saved;
  INSERT INTO public.breezeway_review_events(mapping_id,actor_id,event_type,detail)
  VALUES (saved.id,uid,'mapping_saved',jsonb_build_object('version',saved.version,'destinationItemKey',saved.destination_item_key,'ownerVisible',saved.owner_visible));
  RETURN to_jsonb(saved);
END $$;
REVOKE ALL ON FUNCTION public.save_breezeway_requirement_mapping(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_breezeway_requirement_mapping(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.reserve_breezeway_review_action(_actor_id uuid,_review_id uuid,_action text,_selection jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := _actor_id; r public.breezeway_work_order_reviews%ROWTYPE; c public.breezeway_requirement_captures%ROWTYPE;
  w public.breezeway_work_orders%ROWTYPE; h public.properties%ROWTYPE; attempt public.breezeway_review_attempts%ROWTYPE;
BEGIN
  IF uid IS NULL OR cardinality(public.breezeway_review_scopes_for(uid))=0 THEN RAISE EXCEPTION 'You cannot review this department.'; END IF;
  SELECT * INTO r FROM public.breezeway_work_order_reviews WHERE id=_review_id FOR UPDATE;
  IF r.id IS NULL OR NOT r.department_scope = ANY(public.breezeway_review_scopes_for(uid)) THEN RAISE EXCEPTION 'That review is not available to you.'; END IF;
  SELECT * INTO c FROM public.breezeway_requirement_captures WHERE id=r.capture_id;
  SELECT * INTO w FROM public.breezeway_work_orders WHERE id=r.work_order_id;
  SELECT * INTO h FROM public.properties WHERE id=r.property_id FOR UPDATE;
  IF c.status<>'captured' OR w.id IS NULL OR h.id IS NULL THEN RAISE EXCEPTION 'This review needs attention before it can be saved.'; END IF;
  IF EXISTS (SELECT 1 FROM public.breezeway_review_attempts WHERE review_id=r.id AND status IN ('reserved','external_succeeded','uncertain','needs_review')) THEN
    RAISE EXCEPTION 'A review action is already waiting. Refresh it before trying again.';
  END IF;
  IF _action NOT IN ('approve','send_back') THEN RAISE EXCEPTION 'Unknown review action.'; END IF;
  IF _action='send_back' AND nullif(btrim(_selection->>'comment'),'') IS NULL THEN RAISE EXCEPTION 'Write what needs to change.'; END IF;
  IF _action='approve' AND h.updated_at IS DISTINCT FROM nullif(_selection->>'propertyUpdatedAt','')::timestamptz THEN
    RAISE EXCEPTION 'Home details changed. Refresh the review before approving.';
  END IF;
  IF _action='approve' AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(_selection->'mappingVersions','[]'::jsonb)) v
    LEFT JOIN public.breezeway_requirement_mappings m ON m.id=(v.value->>'id')::uuid AND m.current
    WHERE m.id IS NULL OR m.version<>(v.value->>'version')::integer
  ) THEN RAISE EXCEPTION 'A checklist mapping changed. Refresh the review before approving.'; END IF;
  INSERT INTO public.breezeway_review_attempts(review_id,action,selection,expected_property_updated_at,created_by)
  VALUES (r.id,_action,_selection,h.updated_at,uid) RETURNING * INTO attempt;
  INSERT INTO public.breezeway_review_events(review_id,actor_id,event_type,detail)
  VALUES (r.id,uid,'action_reserved',jsonb_build_object('attemptId',attempt.id,'action',_action,'captureId',c.id));
  RETURN jsonb_build_object('attemptId',attempt.id,'workOrderId',w.id,'taskId',w.breezeway_task_id,'status',attempt.status,'selection',attempt.selection);
END $$;
REVOKE ALL ON FUNCTION public.reserve_breezeway_review_action(uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_breezeway_review_action(uuid,uuid,text,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.settle_breezeway_review_attempt(_attempt_id uuid,_actor_id uuid,_status text,_error text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.breezeway_review_attempts%ROWTYPE; r public.breezeway_work_order_reviews%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.breezeway_review_attempts WHERE id=_attempt_id FOR UPDATE;
  SELECT * INTO r FROM public.breezeway_work_order_reviews WHERE id=a.review_id;
  IF _actor_id IS NULL OR a.created_by IS DISTINCT FROM _actor_id OR NOT r.department_scope=ANY(public.breezeway_review_scopes_for(_actor_id)) THEN
    RAISE EXCEPTION 'That review action is not available to you.';
  END IF;
  IF a.status='finalized' THEN RETURN to_jsonb(a); END IF;
  IF _status NOT IN ('external_succeeded','uncertain','failed','needs_review') THEN RAISE EXCEPTION 'Unknown review result.'; END IF;
  UPDATE public.breezeway_review_attempts SET status=_status,error_message=_error,settled_at=now() WHERE id=a.id RETURNING * INTO a;
  INSERT INTO public.breezeway_review_events(review_id,actor_id,event_type,detail)
  VALUES (a.review_id,_actor_id,'action_'||_status,jsonb_build_object('attemptId',a.id,'error',left(coalesce(_error,''),300)));
  RETURN to_jsonb(a);
END $$;
REVOKE ALL ON FUNCTION public.settle_breezeway_review_attempt(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_breezeway_review_attempt(uuid,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_breezeway_review(_attempt_id uuid,_actor_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  a public.breezeway_review_attempts%ROWTYPE; r public.breezeway_work_order_reviews%ROWTYPE;
  h public.properties%ROWTYPE; w public.breezeway_work_orders%ROWTYPE; changes jsonb; publication jsonb;
  link record; result jsonb; done integer := 0; held jsonb := '[]'::jsonb; project_id uuid; pub_id uuid; actor_name text;
  task_before public.onboarding_tasks%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.breezeway_review_attempts WHERE id=_attempt_id FOR UPDATE;
  SELECT * INTO r FROM public.breezeway_work_order_reviews WHERE id=a.review_id FOR UPDATE;
  IF _actor_id IS NULL OR a.created_by IS DISTINCT FROM _actor_id OR NOT r.department_scope=ANY(public.breezeway_review_scopes_for(_actor_id)) THEN
    RAISE EXCEPTION 'That review action is not available to you.';
  END IF;
  IF a.status='finalized' THEN RETURN jsonb_build_object('status','finalized','reviewId',r.id); END IF;
  IF a.status<>'external_succeeded' THEN RAISE EXCEPTION 'Confirm the Breezeway result before saving the review.'; END IF;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',_actor_id,'role','authenticated')::text,true);
  PERFORM set_config('private.breezeway_review_approved','true',true);
  SELECT full_name INTO actor_name FROM public.profiles WHERE id=_actor_id;
  SELECT * INTO w FROM public.breezeway_work_orders WHERE id=r.work_order_id;
  SELECT * INTO h FROM public.properties WHERE id=r.property_id FOR UPDATE;
  IF a.action='approve' THEN
    IF h.updated_at IS DISTINCT FROM a.expected_property_updated_at THEN RAISE EXCEPTION 'Home details changed. Review the new values before saving.'; END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(coalesce(a.selection->'mappingVersions','[]'::jsonb)) v
      LEFT JOIN public.breezeway_requirement_mappings m ON m.id=(v.value->>'id')::uuid AND m.current
      WHERE m.id IS NULL OR m.version<>(v.value->>'version')::integer
    ) THEN RAISE EXCEPTION 'A checklist mapping changed. Review the new mapping before saving.'; END IF;
    changes := coalesce(a.selection->'writes','[]'::jsonb);
    IF jsonb_array_length(changes)>0 THEN PERFORM public.save_home_profile_card(r.property_id,'Breezeway review',changes); END IF;
    publication := coalesce(a.selection->'publication','{}'::jsonb);
    INSERT INTO public.breezeway_owner_publications(review_id,work_order_id,property_id,task_name,work_type,scheduled_date,completed_at,answers,photos,published_by)
    VALUES (r.id,r.work_order_id,r.property_id,left(coalesce(publication->>'taskName',w.name,'Work'),300),
      CASE WHEN w.department='housekeeping' THEN 'cleaning' WHEN w.department='inspection' THEN 'inspection' ELSE 'maintenance' END,
      w.scheduled_date,w.finished_at,coalesce(publication->'answers','[]'::jsonb),coalesce(publication->'photos','[]'::jsonb),auth.uid())
    ON CONFLICT (review_id) DO NOTHING RETURNING id INTO pub_id;
    FOR link IN SELECT * FROM public.onboarding_task_breezeway_links WHERE breezeway_task_id=w.breezeway_task_id AND requires_breezeway_review LOOP
      result := public.bulk_complete_onboarding_tasks(r.property_id,ARRAY[link.task_id],'Breezeway work approved.',NULL,NULL,false);
      done := done + coalesce((result->>'completed')::integer,0);
      held := held || coalesce(result->'held','[]'::jsonb);
      UPDATE public.onboarding_task_breezeway_links SET review_reopen_reason=NULL,review_reopened_at=NULL WHERE task_id=link.task_id;
    END LOOP;
    UPDATE public.breezeway_work_order_reviews SET status='approved',reviewed_by=auth.uid(),reviewed_at=now(),completed_task_count=done WHERE id=r.id;
  ELSE
    UPDATE public.breezeway_work_order_reviews SET status='sent_back',reviewed_by=auth.uid(),reviewed_at=now(),review_comment=a.selection->>'comment' WHERE id=r.id;
    FOR link IN SELECT * FROM public.onboarding_task_breezeway_links WHERE breezeway_task_id=w.breezeway_task_id AND requires_breezeway_review LOOP
      SELECT id INTO project_id FROM public.onboarding_projects WHERE property_id=r.property_id AND status<>'cancelled' AND completed_at IS NULL ORDER BY created_at DESC LIMIT 1;
      IF project_id IS NULL THEN RAISE EXCEPTION 'The onboarding project is no longer active.'; END IF;
      SELECT * INTO task_before FROM public.onboarding_tasks WHERE id=link.task_id FOR UPDATE;
      UPDATE public.onboarding_tasks SET status='open',completed_at=NULL,completed_by=NULL WHERE id=link.task_id AND status='complete';
      UPDATE public.onboarding_task_breezeway_links SET review_reopen_reason=a.selection->>'comment',review_reopened_at=now() WHERE task_id=link.task_id;
      IF task_before.status='complete' THEN
        INSERT INTO public.onboarding_project_events(project_id,property_id,kind,summary,detail,prior_value,new_value,actor,is_demo)
        VALUES (project_id,r.property_id,'task_reopened','Reopened "' || left(task_before.title,150) || '"',a.selection->>'comment',
          'Completed ' || to_char(task_before.completed_at AT TIME ZONE 'America/Chicago','YYYY-MM-DD'),'Open',auth.uid(),coalesce(task_before.is_demo,false));
        INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,after_value)
        VALUES (auth.uid(),coalesce(actor_name,'ARHA'),'onboarding_task_reopened','onboarding_task',task_before.id,task_before.title,a.selection->>'comment',
          jsonb_build_object('status','open','reopen_kind','breezeway_review'));
      ELSE
        INSERT INTO public.onboarding_project_events(project_id,property_id,kind,summary,detail,prior_value,new_value,actor,is_demo)
        VALUES (project_id,r.property_id,'breezeway_review_sent_back','Breezeway work sent back: "' || left(task_before.title,150) || '"',a.selection->>'comment','Open','Open',auth.uid(),coalesce(task_before.is_demo,false));
        INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,after_value)
        VALUES (auth.uid(),coalesce(actor_name,'ARHA'),'breezeway_review_sent_back','onboarding_task',task_before.id,task_before.title,a.selection->>'comment',
          jsonb_build_object('status',task_before.status,'review','sent_back'));
      END IF;
    END LOOP;
  END IF;
  UPDATE public.breezeway_review_attempts SET status='finalized',settled_at=now() WHERE id=a.id;
  INSERT INTO public.breezeway_review_events(review_id,actor_id,event_type,detail)
  VALUES (r.id,auth.uid(),'review_finalized',jsonb_build_object('action',a.action,'publicationId',pub_id,'completedTasks',done,'held',held));
  RETURN jsonb_build_object('status','finalized','action',a.action,'reviewId',r.id,'completedTasks',done,'held',held,'publicationId',pub_id);
END $$;
REVOKE ALL ON FUNCTION public.finalize_breezeway_review(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_breezeway_review(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.mark_breezeway_review_read(_review_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.breezeway_work_order_reviews%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.breezeway_work_order_reviews WHERE id=_review_id;
  IF auth.uid() IS NULL OR r.id IS NULL OR NOT r.department_scope=ANY(public.breezeway_review_scopes()) THEN RAISE EXCEPTION 'That review is not available to you.'; END IF;
  INSERT INTO public.breezeway_review_events(review_id,actor_id,event_type) VALUES (r.id,auth.uid(),'marked_read');
END $$;
REVOKE ALL ON FUNCTION public.mark_breezeway_review_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_breezeway_review_read(uuid) TO authenticated;

-- New links only: existing linked/completed Tasks retain their previous behavior.
CREATE OR REPLACE FUNCTION public.complete_task_on_work_order_created(_outbound_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE uid uuid := auth.uid(); o record; t record; r jsonb; done int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  SELECT * INTO o FROM public.breezeway_outbound_tasks WHERE id = _outbound_id FOR UPDATE;
  IF NOT FOUND OR o.source_type <> 'onboarding_task' THEN RAISE EXCEPTION 'That work order is not on an onboarding Task.'; END IF;
  IF o.breezeway_task_id IS NULL OR o.status NOT IN ('created','synced') THEN RAISE EXCEPTION 'The work order is not created in Breezeway yet.'; END IF;
  IF o.created_by IS DISTINCT FROM uid AND NOT public.is_onboarding_director(uid) AND NOT public.has_role(uid, 'admin') THEN RAISE EXCEPTION 'Only the person who sent this work order can do this.'; END IF;
  IF EXISTS (SELECT 1 FROM public.onboarding_task_work_order_watch WHERE outbound_id = _outbound_id) THEN RETURN jsonb_build_object('completed', 0, 'already', true, 'held', '[]'::jsonb); END IF;
  SELECT id, status, is_demo INTO t FROM public.onboarding_tasks WHERE id = o.onboarding_task_id;
  IF t.status = 'complete' THEN RETURN jsonb_build_object('completed', 0, 'already', true, 'held', '[]'::jsonb); END IF;
  IF EXISTS (SELECT 1 FROM public.onboarding_task_breezeway_links l WHERE l.task_id=o.onboarding_task_id AND l.breezeway_task_id=o.breezeway_task_id AND l.requires_breezeway_review) THEN
    RETURN jsonb_build_object('completed',0,'already',false,'held',jsonb_build_array(jsonb_build_object('taskId',o.onboarding_task_id,'reason','Approve the completed Breezeway work first.')));
  END IF;
  r := public.bulk_complete_onboarding_tasks(o.property_id, ARRAY[o.onboarding_task_id], 'Breezeway work order ' || o.breezeway_task_id || ' created.', NULL, NULL, false);
  done := COALESCE((r->>'completed')::int, 0);
  IF done > 0 THEN INSERT INTO public.onboarding_task_work_order_watch(outbound_id, task_id, property_id, breezeway_task_id, completed_by, is_demo)
    VALUES (o.id, o.onboarding_task_id, o.property_id, o.breezeway_task_id, uid, COALESCE(t.is_demo, false)); END IF;
  RETURN jsonb_build_object('completed', done, 'already', false, 'held', COALESCE(r->'held', '[]'::jsonb));
END $function$;
REVOKE ALL ON FUNCTION public.complete_task_on_work_order_created(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_task_on_work_order_created(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_onboarding_task_breezeway(_task_id uuid, _tentative_date date, _assignee_choice text, _breezeway_person_id bigint, _breezeway_ref text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private' AS $function$
DECLARE
  _actor uuid := auth.uid(); _task public.onboarding_tasks%ROWTYPE; _project public.onboarding_projects%ROWTYPE;
  _prior public.onboarding_task_breezeway_links%ROWTYPE; _had_prior boolean; _ref text := btrim(COALESCE(_breezeway_ref, ''));
  _bz_id bigint; _bz_url text; _name text; _other text; _saved public.onboarding_task_breezeway_links%ROWTYPE;
BEGIN
  IF _actor IS NULL OR NOT COALESCE(private.is_onboarding_staff(_actor), false) THEN RAISE EXCEPTION 'Onboarding staff access is required.'; END IF;
  SELECT * INTO _task FROM public.onboarding_tasks WHERE id = _task_id FOR UPDATE;
  IF NOT FOUND OR _task.archived_at IS NOT NULL THEN RAISE EXCEPTION 'That task is not available.'; END IF;
  IF _task.title !~* '^\s*(draft\s+)?work order\s*:' THEN RAISE EXCEPTION 'Only Work order tasks carry a Breezeway work order.'; END IF;
  IF private.onboarding_work_locked(ARRAY[_task.property_id]) THEN RAISE EXCEPTION 'Operations has this home, so onboarding tasks are locked.'; END IF;
  SELECT * INTO _project FROM public.onboarding_projects WHERE property_id = _task.property_id AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 1;
  IF NOT COALESCE(private.is_supervisor(_actor) OR public.is_onboarding_director(_actor) OR _project.project_manager = _actor OR _project.director = _actor OR _task.assigned_to = _actor, false) THEN RAISE EXCEPTION 'This work is not assigned to you or a project you lead.'; END IF;
  IF _assignee_choice IS NOT NULL AND _assignee_choice NOT IN ('unassigned', 'person') THEN RAISE EXCEPTION 'Choose a Breezeway person or Leave unassigned.'; END IF;
  IF _assignee_choice = 'person' THEN
    SELECT btrim(concat_ws(' ', first_name, last_name)) INTO _name FROM public.breezeway_people WHERE breezeway_person_id = _breezeway_person_id AND active AND NOT COALESCE(is_integration_identity, false);
    IF _name IS NULL THEN RAISE EXCEPTION 'That person is not active in Breezeway.'; END IF;
  ELSE _breezeway_person_id := NULL; END IF;
  IF _ref <> '' THEN
    IF _ref ~ '^#?[0-9]{1,15}$' THEN _bz_id := replace(_ref, '#', '')::bigint;
    ELSIF _ref ~* '^https://app\.breezeway\.io/\S*?\mtasks?/[0-9]{1,15}' THEN _bz_id := substring(_ref from '(?i)tasks?/([0-9]{1,15})')::bigint; _bz_url := _ref;
    ELSE RAISE EXCEPTION 'Paste the Breezeway task number, or its link from app.breezeway.io.'; END IF;
    SELECT t.title INTO _other FROM public.onboarding_task_breezeway_links l JOIN public.onboarding_tasks t ON t.id = l.task_id WHERE l.breezeway_task_id = _bz_id AND l.task_id <> _task_id;
    IF _other IS NOT NULL THEN RAISE EXCEPTION 'That Breezeway task is already linked to %.', _other; END IF;
  END IF;
  SELECT * INTO _prior FROM public.onboarding_task_breezeway_links WHERE task_id = _task_id FOR UPDATE;
  _had_prior := FOUND;
  INSERT INTO public.onboarding_task_breezeway_links AS l(task_id, property_id, tentative_date, assignee_choice, breezeway_person_id, assignee_name,breezeway_task_id,breezeway_url,is_demo,created_by,updated_by,requires_breezeway_review)
  VALUES (_task_id,_task.property_id,_tentative_date,_assignee_choice,_breezeway_person_id,_name,_bz_id,_bz_url,COALESCE(_task.is_demo,false),_actor,_actor,_task.status<>'complete')
  ON CONFLICT (task_id) DO UPDATE SET tentative_date=EXCLUDED.tentative_date,assignee_choice=EXCLUDED.assignee_choice,breezeway_person_id=EXCLUDED.breezeway_person_id,
    assignee_name=EXCLUDED.assignee_name,breezeway_task_id=EXCLUDED.breezeway_task_id,breezeway_url=EXCLUDED.breezeway_url,updated_by=_actor,updated_at=now()
  RETURNING * INTO _saved;
  INSERT INTO public.onboarding_task_breezeway_events(task_id,property_id,actor,before_value,after_value,is_demo)
  VALUES (_task_id,_task.property_id,_actor,
    CASE WHEN _had_prior THEN jsonb_build_object('tentative_date',_prior.tentative_date,'assignee_choice',_prior.assignee_choice,'breezeway_person_id',_prior.breezeway_person_id,'assignee_name',_prior.assignee_name,'breezeway_task_id',_prior.breezeway_task_id,'breezeway_url',_prior.breezeway_url) END,
    jsonb_build_object('tentative_date',_saved.tentative_date,'assignee_choice',_saved.assignee_choice,'breezeway_person_id',_saved.breezeway_person_id,'assignee_name',_saved.assignee_name,'breezeway_task_id',_saved.breezeway_task_id,'breezeway_url',_saved.breezeway_url,'requires_breezeway_review',_saved.requires_breezeway_review),COALESCE(_task.is_demo,false));
  RETURN to_jsonb(_saved);
END $function$;
REVOKE ALL ON FUNCTION public.save_onboarding_task_breezeway(uuid,date,text,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_onboarding_task_breezeway(uuid,date,text,bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_onboarding_from_breezeway(_link_id uuid,_breezeway_task_id bigint,_property_id uuid,_status text,_task_updated_at timestamptz,_property_updated_at timestamptz,_project_updated_at timestamptz,_breezeway_updated_at timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE link breezeway_outbound_tasks%ROWTYPE; task onboarding_tasks%ROWTYPE; home properties%ROWTYPE; project onboarding_projects%ROWTYPE; capture jsonb;
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Integration access required.'; END IF;
  IF lower(coalesce(_status,'')) NOT IN ('finished','approved','closed','completed','complete') THEN RETURN false; END IF;
  SELECT * INTO project FROM onboarding_projects WHERE property_id=_property_id AND status<>'cancelled' FOR UPDATE;
  SELECT * INTO home FROM properties WHERE id=_property_id AND archived_at IS NULL FOR UPDATE;
  IF project.id IS NULL OR home.id IS NULL THEN RETURN false; END IF;
  PERFORM id FROM onboarding_tasks WHERE property_id=_property_id AND archived_at IS NULL ORDER BY id FOR UPDATE;
  SELECT * INTO link FROM breezeway_outbound_tasks WHERE id=_link_id AND source_type='onboarding_task' AND breezeway_task_id=_breezeway_task_id AND property_id=_property_id FOR UPDATE;
  IF link.id IS NULL OR link.onboarding_task_id IS NULL THEN RETURN false; END IF;
  IF home.breezeway_property_id IS DISTINCT FROM link.breezeway_home_id OR home.breezeway_mapping_state::text IS DISTINCT FROM 'verified' THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.onboarding_task_breezeway_links l WHERE l.task_id=link.onboarding_task_id AND l.breezeway_task_id=_breezeway_task_id AND l.requires_breezeway_review) THEN RETURN false; END IF;
  SELECT * INTO task FROM onboarding_tasks WHERE id=link.onboarding_task_id AND property_id=_property_id AND archived_at IS NULL;
  IF task.id IS NULL OR task.status IN ('complete','carryover') OR task.completed_at IS NOT NULL THEN RETURN false; END IF;
  IF task.updated_at IS DISTINCT FROM _task_updated_at OR home.updated_at IS DISTINCT FROM _property_updated_at OR project.updated_at IS DISTINCT FROM _project_updated_at THEN RETURN false; END IF;
  IF project.completed_at IS NOT NULL OR home.handoff_accepted_at IS NOT NULL OR home.lifecycle_status IN ('handoff_requested','active_operations') OR private.onboarding_work_locked(ARRAY[_property_id]) THEN RETURN false; END IF;
  IF coalesce(task.blocker,'')<>'' OR (task.requires_owner_approval AND task.owner_approval_status IS DISTINCT FROM 'approved') THEN RETURN false; END IF;
  SELECT new_value::jsonb INTO capture FROM onboarding_project_events WHERE project_id=project.id AND kind='stage_capture:'||task.stage ORDER BY (new_value::jsonb->>'revision')::integer DESC LIMIT 1;
  IF capture->>'status' IN ('complete','awaiting_review') THEN RETURN false; END IF;
  UPDATE onboarding_tasks SET status='complete',completed_at=now(),completed_by=NULL WHERE id=task.id;
  INSERT INTO audit_log(actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  VALUES('Breezeway','onboarding_task_completed_in_breezeway','onboarding_task',task.id,task.title,'Completed in Breezeway',jsonb_build_object('status',task.status),jsonb_build_object('status','complete','breezeway_task_id',_breezeway_task_id,'breezeway_updated_at',_breezeway_updated_at));
  INSERT INTO onboarding_notes(property_id,task_id,body,is_demo) VALUES(_property_id,task.id,'Completed in Breezeway',coalesce(task.is_demo,false));
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.complete_onboarding_from_breezeway(uuid,bigint,uuid,text,timestamptz,timestamptz,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_onboarding_from_breezeway(uuid,bigint,uuid,text,timestamptz,timestamptz,timestamptz,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.owner_home_work_orders(_program_id uuid,_property_ids uuid[],_preview boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $function$
WITH visible AS (SELECT property_id FROM private.owner_current_properties(_program_id,_property_ids,_preview)),
orders AS (
  SELECT w.id,w.property_id,w.linked_ticket_id,
    CASE WHEN w.status IN ('Created','In Progress','Finished','Approved','Closed','Deleted') THEN w.status ELSE 'Unknown' END AS status,
    w.scheduled_date,w.created_at,w.finished_at,
    coalesce(pub.task_name,CASE w.department WHEN 'housekeeping' THEN 'Cleaning work' WHEN 'inspection' THEN 'Inspection work' ELSE 'Maintenance work' END) AS name,
    CASE w.department WHEN 'housekeeping' THEN 'cleaning' WHEN 'inspection' THEN 'inspection' ELSE 'maintenance' END AS department,
    CASE WHEN w.status='Approved' AND pub.id IS NOT NULL THEN jsonb_build_object('answers',pub.answers,'publishedPhotoUrls',pub.photos) END AS "approvedDetails"
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id
  JOIN public.breezeway_work_orders w ON w.property_id=v.property_id AND w.department IN ('maintenance','inspection','housekeeping')
  LEFT JOIN LATERAL (SELECT * FROM public.breezeway_owner_publications op WHERE op.work_order_id=w.id ORDER BY op.published_at DESC,op.id DESC LIMIT 1) pub ON true
  WHERE w.status<>'Deleted'
), docs AS (
  SELECT d.id AS document_id,left(coalesce(d.original_filename,d.title,'File'),300) AS name,d.property_id,t.id AS ticket_id
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id JOIN public.tickets t ON t.property_id=v.property_id AND t.is_demo=p.is_demo
  JOIN public.documents d ON d.entity_type='ticket' AND d.entity_id=t.id AND d.property_id=t.property_id AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id AND d.is_demo=p.is_demo
  WHERE d.visibility='owner_shared' AND d.upload_status='stored' AND d.deleted_at IS NULL AND d.archived_at IS NULL AND (_preview OR public.owner_document_access(d.id,auth.uid()))
)
SELECT jsonb_build_object('orders',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.scheduled_date DESC NULLS LAST,o.created_at DESC,o.id) FROM orders o),'[]'::jsonb),
  'ticketDocuments',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.document_id) FROM docs d),'[]'::jsonb)) $function$;
REVOKE ALL ON FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean) TO authenticated,service_role;

INSERT INTO public.audit_log(actor_label,action,entity_type,reason)
VALUES ('Admin','breezeway_owner_review.apply','migration','Approved: apply breezeway-owner-review');
