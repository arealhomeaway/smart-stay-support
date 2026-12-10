-- Revised Dec 10. Approval only: Approved: apply ao-auto-enroll.
-- No global role or Director helper is changed. Authority is a protected,
-- transaction-bound enrollment capability; caller-settable flags grant nothing.
CREATE TABLE public.active_owner_enrollment_contexts (
 transaction_id bigint PRIMARY KEY, actor_id uuid NOT NULL, property_id uuid NOT NULL,
 request_id uuid NOT NULL, step text NOT NULL, input jsonb NOT NULL, account_id uuid
);
GRANT ALL ON public.active_owner_enrollment_contexts TO service_role;
ALTER TABLE public.active_owner_enrollment_contexts ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION private.auto_enrollment_scope(_property_id uuid,_program_id uuid,_steps text[]) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM active_owner_enrollment_contexts c JOIN properties h ON h.id=c.property_id
 WHERE c.transaction_id=txid_current() AND c.actor_id=auth.uid() AND c.step=ANY(_steps)
 AND (_property_id IS NULL OR c.property_id=_property_id)
 AND (_program_id IS NULL OR EXISTS(SELECT 1 FROM owner_programs p WHERE p.id=_program_id
   AND p.owner_record_id=h.owner_record_id AND p.is_demo=h.is_demo AND p.archived_at IS NULL
   AND (NOT EXISTS(SELECT 1 FROM active_owner_enrollment_runs r WHERE r.id=c.request_id AND r.program_id IS NOT NULL)
     OR EXISTS(SELECT 1 FROM active_owner_enrollment_runs r WHERE r.id=c.request_id AND r.program_id=p.id)))));
$$;
REVOKE ALL ON FUNCTION private.auto_enrollment_scope(uuid,uuid,text[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.active_owner_enrollment_step(_request_id uuid, _step text, _input jsonb, _account_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE auto boolean; has_email boolean; no_login boolean; opened int; prior int; run public.active_owner_enrollment_runs; home public.properties; owner public.property_owners;
 p public.owner_programs; date_value date; receipt jsonb; seeded jsonb; previous jsonb; phase_value text; template public.owner_task_templates;
BEGIN
 auto:=EXISTS(SELECT 1 FROM public.active_owner_enrollment_contexts c WHERE c.transaction_id=txid_current()
  AND c.actor_id=auth.uid() AND c.property_id=(_input->>'propertyId')::uuid AND c.request_id=_request_id
  AND c.step=_step AND c.input=_input AND c.account_id IS NOT DISTINCT FROM _account_id);
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.is_onboarding_director(auth.uid()) OR auto) THEN
  RAISE EXCEPTION 'Only the Onboarding Director or an Admin can enroll.';
 END IF;
 -- Missing details are allowed only inside the exact scoped automatic checkpoint.
 -- auto comes only from the protected context row above, never a setting.
 has_email:=length(trim(coalesce(_input->>'email','')))>0;
 no_login:=auto AND NOT has_email;
 IF _request_id IS NULL OR _input IS NULL OR jsonb_typeof(_input)<>'object'
 OR length(trim(coalesce(_input->>'name',''))) NOT BETWEEN 2 AND 120
 OR (NOT no_login AND (length(coalesce(_input->>'email','')) NOT BETWEEN 3 AND 255
 OR (_input->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
 OR length(coalesce(_input->>'reason',''))>1000 OR length(coalesce(_input->>'notes',''))>4000 THEN
   RAISE EXCEPTION 'Check homeowner details and closing date before enrolling.';
 END IF;
 date_value:=CASE WHEN auto THEN nullif(_input->>'closingDate','')::date ELSE (_input->>'closingDate')::date END;
 IF (date_value IS NULL AND NOT auto) OR (date_value IS NOT NULL AND NOT isfinite(date_value)) THEN RAISE EXCEPTION 'A closing date is required.'; END IF;
 SELECT * INTO home FROM properties WHERE id=(_input->>'propertyId')::uuid FOR UPDATE;
 IF NOT FOUND OR home.archived_at IS NOT NULL OR home.owner_record_id IS DISTINCT FROM (_input->>'ownerRecordId')::uuid THEN
  RAISE EXCEPTION 'The home changed its Owner. Refresh before enrolling.';
 END IF;
 IF private.is_synthetic_account() AND NOT home.is_demo THEN RAISE EXCEPTION 'Test accounts can only enroll practice homes.'; END IF;
 SELECT * INTO owner FROM property_owners WHERE id=home.owner_record_id AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'An active homeowner record is required.'; END IF;
 IF home.actual_closing_on IS NOT NULL AND home.actual_closing_on<>date_value AND length(trim(coalesce(_input->>'reason','')))<5 THEN
  RAISE EXCEPTION 'Give the reason for changing the confirmed date.';
 END IF;
 IF (SELECT count(*) FROM owner_programs WHERE owner_record_id=owner.id AND is_demo=home.is_demo AND archived_at IS NULL AND status NOT IN ('closed','completed','complete'))>1 THEN
  RAISE EXCEPTION 'Resolve conflicting homeowner programs before enrolling.';
 END IF;
 IF EXISTS(SELECT 1 FROM profiles f JOIN user_roles r ON r.user_id=f.id WHERE lower(f.email)=lower(_input->>'email') AND r.role<>'owner') THEN
  RAISE EXCEPTION 'That email belongs to a staff account. Use the homeowner''s own email.';
 END IF;
 IF EXISTS(SELECT 1 FROM owner_programs existing_program JOIN profiles f ON f.id=existing_program.owner_user_id
 WHERE existing_program.owner_record_id=owner.id AND existing_program.archived_at IS NULL AND existing_program.status NOT IN ('closed','completed','complete')
 AND lower(f.email)<>lower(_input->>'email')) THEN
  RAISE EXCEPTION 'This Owner has a different linked login. An Admin must review account identity first.';
 END IF;
 -- Serializes same-home and same-owner saves; durable checkpoint survives network interruptions.
 INSERT INTO active_owner_enrollment_runs(id,actor_id,property_id,input) VALUES(_request_id,auth.uid(),home.id,_input) ON CONFLICT DO NOTHING;
 SELECT * INTO run FROM active_owner_enrollment_runs WHERE id=_request_id FOR UPDATE;
 IF run.actor_id<>auth.uid() OR run.input IS DISTINCT FROM _input THEN RAISE EXCEPTION 'Retry with the original enrollment details.'; END IF;
 IF _step='prepare' THEN RETURN jsonb_build_object('programId',run.program_id); END IF;
 IF _step NOT IN ('account','enrollment','closing','activation','onboarding','operating','welcome') THEN RAISE EXCEPTION 'Unknown enrollment step.'; END IF;
 IF run.checkpoints ? _step THEN RETURN run.checkpoints->_step; END IF;
 IF _step<>'account' AND NOT (run.checkpoints ? (CASE _step WHEN 'enrollment' THEN 'account' WHEN 'closing' THEN 'enrollment'
   WHEN 'activation' THEN 'closing' WHEN 'onboarding' THEN 'activation' WHEN 'operating' THEN 'onboarding' ELSE 'operating' END)) THEN
  RAISE EXCEPTION 'Finish the preceding enrollment step before continuing.';
 END IF;
 IF _step='account' AND no_login THEN
  -- No homeowner email yet: no login now; the program still goes live. A later run with the email adds the login and welcome.
  IF _account_id IS NOT NULL THEN RAISE EXCEPTION 'The login does not match this email.'; END IF;
  receipt:=jsonb_build_object('programId',run.program_id,'skipped','no_email');
 ELSIF _step='account' THEN
  IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=_account_id AND lower(email)=lower(_input->>'email')) THEN RAISE EXCEPTION 'The login does not match this email.'; END IF;
  PERFORM 1 FROM auth.users WHERE id=_account_id AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<=now()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'An enabled homeowner login is required.'; END IF;
   IF EXISTS(SELECT 1 FROM user_roles WHERE user_id=_account_id AND role<>'owner') THEN RAISE EXCEPTION 'Staff logins cannot be used for homeowners.'; END IF;
  INSERT INTO user_roles(user_id,role) VALUES(_account_id,'owner') ON CONFLICT(user_id,role) DO NOTHING;
  INSERT INTO audit_log(actor_id,action,entity_type,entity_id,after_value)
   VALUES(auth.uid(),'owner.enrollment_login','user',_account_id,jsonb_build_object('requestId',run.id,'propertyId',home.id,'role','owner'));
  UPDATE active_owner_enrollment_runs SET account_id=_account_id WHERE id=run.id;
  receipt:=jsonb_build_object('programId',run.program_id);
 ELSE
  IF (no_login AND (run.account_id IS NOT NULL OR _account_id IS NOT NULL))
   OR (NOT no_login AND (run.account_id IS NULL OR run.account_id IS DISTINCT FROM _account_id)) THEN RAISE EXCEPTION 'Check the homeowner login first.'; END IF;
  IF _step='enrollment' THEN
   IF NOT no_login AND (NOT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_account_id AND role='owner')
    OR EXISTS(SELECT 1 FROM user_roles WHERE user_id=_account_id AND role<>'owner')) THEN RAISE EXCEPTION 'An owner-only login is required.'; END IF;
   -- Existing enrollment/link action, not a separate program creator. Prevent early queue until final step.
   receipt:=public.create_owner_program(home.id);
   SELECT * INTO p FROM owner_programs WHERE id=(receipt->>'programId')::uuid FOR UPDATE;
   IF no_login THEN
    NULL;
   ELSIF home.is_demo THEN
    IF NOT private.demo_owner_link_ok(_account_id,p.id) THEN RAISE EXCEPTION 'Link this practice account through the existing demo owner action first.'; END IF;
   ELSE
    PERFORM public.staff_link_owner_account(p.id, _account_id);
   END IF;
   UPDATE active_owner_enrollment_runs SET program_id=p.id WHERE id=run.id;
    UPDATE property_owners SET name=trim(_input->>'name'),email=CASE WHEN no_login THEN email ELSE lower(trim(_input->>'email')) END WHERE id=owner.id;
   INSERT INTO owner_program_events(program_id,kind,summary,actor_id,detail) VALUES(p.id,'owner_enrollment_details','Homeowner enrollment details saved.',auth.uid(),jsonb_build_object('requestId',run.id,'previousName',owner.name,'previousEmail',owner.email));
  ELSE
   SELECT * INTO p FROM owner_programs WHERE id=run.program_id FOR UPDATE;
   IF NOT FOUND OR p.owner_record_id<>owner.id OR (NOT no_login AND p.owner_user_id<>_account_id) OR (no_login AND p.owner_user_id IS NOT NULL) THEN RAISE EXCEPTION 'Program identity changed. Review before retrying.'; END IF;
   IF p.status IN ('paused','closed','completed','complete') THEN RAISE EXCEPTION 'Paused or closed participation cannot be restarted through enrollment.'; END IF;
   IF _step='closing' THEN
    IF date_value IS NULL THEN RAISE EXCEPTION 'A closing date is required.'; END IF;
    IF home.actual_closing_on IS NOT NULL THEN
     IF home.actual_closing_on<>date_value THEN PERFORM public.correct_actual_closing(home.id,date_value,_input->>'reason'); END IF;
    ELSE
      UPDATE properties SET planned_closing_on=date_value WHERE id=home.id;
    END IF;
    previous:=(SELECT to_jsonb(e) FROM owner_program_properties e WHERE program_id=p.id AND property_id=home.id);
    UPDATE owner_program_properties SET closing_date=date_value,closing_confirmed=(home.actual_closing_on IS NOT NULL) WHERE program_id=p.id AND property_id=home.id;
    INSERT INTO owner_program_events(program_id,kind,summary,actor_id,detail) VALUES(p.id,'enrollment_closing_saved','Expected or confirmed closing date recorded during enrollment.',auth.uid(),jsonb_build_object('propertyId',home.id,'previous',previous,'date',date_value,'reason',_input->>'reason','requestId',run.id));
    INSERT INTO audit_log(actor_id,action,entity_type,entity_id,before_value,after_value) VALUES(auth.uid(),'owner.enrollment_closing','property',home.id,to_jsonb(home),jsonb_build_object('date',date_value,'confirmed',home.actual_closing_on IS NOT NULL,'requestId',run.id));
    SELECT * INTO p FROM owner_programs WHERE id=run.program_id FOR UPDATE;
    seeded:=public.change_owner_program(p.id,p.report_version,'settings',_settings=>jsonb_build_object('onboardingLead',_input->'onboardingLead','operationsLead',_input->'operationsLead','dfyConfirmed',coalesce(p.dfy_confirmed,false),'internalNotes',_input->>'notes'));
   ELSIF _step='activation' THEN
    IF p.status NOT IN ('active','target_reached') THEN PERFORM public.activate_owner_program(p.id,p.report_version,NULL); END IF;
    ELSIF _step IN ('onboarding','operating') THEN
    phase_value:=CASE WHEN _step='onboarding' THEN 'onboarding' ELSE 'ongoing' END;
    seeded:=public.change_owner_program(p.id,p.report_version,'seed_roadmap',_phase=>phase_value);
    -- Existing release creates prepared participation Opportunities. Open only these templates; Finance/internal Tasks unchanged.
    -- Batch release (0160): per-Opportunity alerts suppressed; one summary for the whole enrollment after the operating step.
    PERFORM public.owner_release_batch_begin();
    UPDATE owner_reviews SET status='awaiting_owner' WHERE program_id=p.id AND status='prepared' AND phase=phase_value AND template_id IS NOT NULL
     AND (phase_value='ongoing' OR property_id=home.id);
    GET DIAGNOSTICS opened = ROW_COUNT;
    IF _step='operating' THEN
      prior:=coalesce((run.checkpoints->'onboarding'->>'opened')::int,0);
     PERFORM public.owner_release_summary(p.id, prior+opened, ARRAY[home.id]);
    ELSE
     PERFORM set_config('resolve.owner_release_batch','off',true);
    END IF;
    receipt:=jsonb_build_object('programId',p.id,'added',coalesce((seeded->>'added')::int,0),'opened',opened);
   ELSIF _step='welcome' AND no_login THEN
    RAISE EXCEPTION 'Add the homeowner''s email first.';
   ELSIF _step='welcome' THEN
    PERFORM public.enroll_active_owner(home.id,_account_id);
    receipt:=jsonb_build_object('programId',p.id,'held',coalesce((SELECT value->>'review' FROM app_settings WHERE key='owner_welcome_template'),'draft')<>'approved');
   END IF;
   END IF;
 END IF;
 receipt:=coalesce(receipt,jsonb_build_object('programId',coalesce(p.id,run.program_id)));
 UPDATE active_owner_enrollment_runs SET checkpoints=checkpoints||jsonb_build_object(_step,receipt),updated_at=now() WHERE id=run.id;
 RETURN receipt;
END $function$;

CREATE OR REPLACE FUNCTION public.create_owner_program(_property_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE actor uuid:=CASE WHEN private.auto_enrollment_scope(_property_id,NULL,ARRAY['enrollment','welcome']) THEN auth.uid() ELSE private.owner_lifecycle_staff(true) END; home public.properties; owner public.property_owners;
 program public.owner_programs; included_program uuid; result jsonb;
BEGIN
 IF NOT (private.is_active_owner_authority(actor) OR private.auto_enrollment_scope(_property_id,NULL,ARRAY['enrollment','welcome'])) THEN RAISE EXCEPTION 'Only the Onboarding Director or a Platform Owner can enroll a home in Active Owner.'; END IF;
 IF coalesce(private.is_synthetic_account(),false) AND NOT EXISTS(SELECT 1 FROM public.properties WHERE id=_property_id AND is_demo IS TRUE) THEN RAISE EXCEPTION 'Test accounts can only enroll demo homes.'; END IF;
 SELECT * INTO home FROM public.properties WHERE id=_property_id;
 IF NOT FOUND OR home.owner_record_id IS NULL OR home.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Link this current Property to its canonical Owner before enrolling it.'; END IF;
 SELECT * INTO owner FROM public.property_owners WHERE id=home.owner_record_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR NOT owner.active THEN RAISE EXCEPTION 'Enrollment requires an active canonical Owner.'; END IF;
 SELECT * INTO program FROM public.owner_programs p WHERE p.owner_record_id=owner.id AND p.is_demo=home.is_demo AND p.archived_at IS NULL AND p.status NOT IN('closed','completed','complete') FOR UPDATE NOWAIT;
 SELECT h.* INTO home FROM public.properties h WHERE h.id=_property_id AND h.owner_record_id=owner.id AND h.is_demo=home.is_demo AND h.archived_at IS NULL FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'The Property Owner or demo mode changed. Review enrollment again.'; END IF;
 IF home.is_demo AND NOT (coalesce(public.has_role(actor,'admin'),false) OR coalesce(public.is_onboarding_director(actor),false) OR private.auto_enrollment_scope(_property_id,NULL,ARRAY['enrollment','welcome'])) THEN RAISE EXCEPTION 'Only an administrator or the Onboarding Director can create a demo owner program.'; END IF;
 SELECT e.program_id INTO included_program FROM public.owner_program_properties e WHERE e.property_id=home.id AND e.inclusion_status='included';
 IF included_program IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.owner_programs p WHERE p.id=included_program AND p.owner_record_id=owner.id AND p.is_demo=home.is_demo) THEN RAISE EXCEPTION 'This Property has conflicting enrollment. Preserve its history and reconcile the canonical Owner.'; END IF;
  RETURN jsonb_build_object('programId',included_program,'alreadyExists',true);
 END IF;
 IF program.id IS NOT NULL THEN
  result:=public.change_owner_program(program.id,program.report_version,'add_property',home.id,home.actual_closing_on);
  RETURN jsonb_build_object('programId',program.id,'alreadyExists',true);
 END IF;
 INSERT INTO public.owner_programs(property_id,owner_record_id,owner_name,owner_email,status,started_on,ends_on,target_hours,operating_target_hours,
  onboarding_target_hours,ongoing_target_hours,created_by,is_demo)
 VALUES(home.id,owner.id,owner.name,owner.email,'draft',NULL,NULL,100,105,60,40,actor,home.is_demo) RETURNING * INTO program;
 INSERT INTO public.owner_program_properties(program_id,property_id,added_by,is_demo) VALUES(program.id,home.id,actor,home.is_demo);
 INSERT INTO public.owner_program_events(program_id,property_id,kind,summary,actor_id,detail)
 VALUES(program.id,home.id,'program_created','Program created as a draft.',actor,jsonb_build_object('ownerId',owner.id));
 RETURN jsonb_build_object('programId',program.id,'alreadyExists',false);
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'The canonical Owner or program is being updated. Refresh and try enrollment again.';
END $function$;

CREATE OR REPLACE FUNCTION private.owner_lifecycle_program(_program_id uuid, _expected_version uuid, _supervisor boolean DEFAULT true)
 RETURNS owner_programs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE program public.owner_programs; actor uuid:=CASE WHEN private.auto_enrollment_scope(NULL,_program_id,ARRAY['enrollment','closing','onboarding','operating']) THEN auth.uid() ELSE private.owner_lifecycle_staff(_supervisor) END; BEGIN
 SELECT * INTO program FROM public.owner_programs WHERE id=_program_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR _expected_version IS NULL OR program.report_version IS DISTINCT FROM _expected_version THEN
  RAISE EXCEPTION 'The program changed. Review the current details before saving; your draft can be kept.';
 END IF;
 IF program.archived_at IS NOT NULL OR program.status IN('closed','completed','complete') THEN RAISE EXCEPTION 'This program is no longer open for changes.'; END IF;
 IF program.is_demo AND NOT (coalesce(public.has_role(actor,'admin'),false) OR coalesce(public.is_onboarding_director(actor),false) OR private.auto_enrollment_scope(NULL,_program_id,ARRAY['enrollment','closing','onboarding','operating'])) THEN RAISE EXCEPTION 'Only an administrator or the Onboarding Director can change a demo owner program.'; END IF;
 PERFORM 1 FROM public.property_owners WHERE id=program.owner_record_id AND active FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'This program requires an active canonical Owner.'; END IF;
 RETURN program;
END $function$;

CREATE OR REPLACE FUNCTION public.change_owner_program(_program_id uuid, _expected_version uuid, _action text, _property_id uuid DEFAULT NULL::uuid, _closing_date date DEFAULT NULL::date, _settings jsonb DEFAULT NULL::jsonb, _status text DEFAULT NULL::text, _reason text DEFAULT NULL::text, _phase text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE program public.owner_programs; home public.properties; owner public.property_owners; enrollment public.owner_program_properties; lead_ids uuid[];
 template public.owner_task_templates; property_ids uuid[]; target_id uuid; review_id uuid; added integer:=0; kind text; summary text;
 previous_value text; new_value text; detail jsonb:='{}'::jsonb; actor uuid:=auth.uid(); allowed boolean;
BEGIN
 IF private.auto_enrollment_scope(NULL,_program_id,ARRAY['enrollment','closing','onboarding','operating'])
 AND NOT ((_action='add_property' AND private.auto_enrollment_scope(_property_id,_program_id,ARRAY['enrollment']))
 OR (_action='settings' AND private.auto_enrollment_scope(NULL,_program_id,ARRAY['closing']))
 OR (_action='seed_roadmap' AND ((_phase='onboarding' AND private.auto_enrollment_scope(NULL,_program_id,ARRAY['onboarding']))
 OR (_phase='ongoing' AND private.auto_enrollment_scope(NULL,_program_id,ARRAY['operating'])))))
 THEN RAISE EXCEPTION 'This action is outside automatic enrollment.'; END IF;
 IF _action='add_property' AND NOT (private.is_active_owner_authority(auth.uid()) OR private.auto_enrollment_scope(_property_id,_program_id,ARRAY['enrollment'])) THEN RAISE EXCEPTION 'Only the Onboarding Director or a Platform Owner can enroll a home in Active Owner.'; END IF;
 IF _action='add_property' AND coalesce(private.is_synthetic_account(),false) AND NOT EXISTS(SELECT 1 FROM public.properties WHERE id=_property_id AND is_demo IS TRUE) THEN RAISE EXCEPTION 'Test accounts can only add demo homes.'; END IF;
 program:=private.owner_lifecycle_program(_program_id,_expected_version,true);
 IF _action IN('add_property','remove_property','confirm_closing') THEN
  SELECT * INTO home FROM public.properties WHERE id=_property_id FOR SHARE NOWAIT;
  IF NOT FOUND THEN RAISE EXCEPTION 'The Property is not available.'; END IF;
  SELECT * INTO enrollment FROM public.owner_program_properties WHERE program_id=program.id AND property_id=home.id FOR UPDATE NOWAIT;
  IF _action='add_property' THEN
   IF home.archived_at IS NOT NULL OR home.owner_record_id IS DISTINCT FROM program.owner_record_id OR home.is_demo IS DISTINCT FROM program.is_demo THEN
    RAISE EXCEPTION 'This Property and program must have the same current canonical Owner and demo mode.';
   END IF;
   IF EXISTS(SELECT 1 FROM public.owner_program_properties e WHERE e.property_id=home.id AND e.inclusion_status='included') THEN
    RAISE EXCEPTION 'That Property is already part of a participation program.';
   END IF;
   IF enrollment.program_id IS NOT NULL THEN RAISE EXCEPTION 'This Property already has retained enrollment history. Review that record before changing enrollment.'; END IF;
   IF _closing_date IS NOT NULL AND (NOT isfinite(_closing_date) OR _closing_date>current_date) THEN RAISE EXCEPTION 'Choose a confirmed closing date no later than today.'; END IF;
   IF program.started_on IS NOT NULL AND NOT (private.is_active_owner_authority(actor) OR private.auto_enrollment_scope(_property_id,_program_id,ARRAY['enrollment'])) THEN
    RAISE EXCEPTION 'Adding a Property after activation requires an administrator and its confirmed closing date.';
   END IF;
   INSERT INTO public.owner_program_properties(program_id,property_id,closing_date,closing_confirmed,added_by,added_on,is_demo)
    VALUES(program.id,home.id,_closing_date,_closing_date IS NOT NULL,actor,current_date,program.is_demo);
   kind:='property_added'; summary:=CASE WHEN program.started_on IS NULL THEN 'Property added to the program.' ELSE 'Property added after activation. The 90-day timeline and combined target are unchanged.' END;
   detail:=jsonb_build_object('closingDate',_closing_date);
  ELSIF _action='remove_property' THEN
   IF enrollment.program_id IS NULL OR enrollment.inclusion_status<>'included' OR enrollment.archived_at IS NOT NULL THEN RAISE EXCEPTION 'This Property is not currently included in the program.'; END IF;
   IF length(trim(coalesce(_reason,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Explain why this Property is being removed.'; END IF;
   IF (SELECT count(*) FROM public.owner_program_properties e WHERE e.program_id=program.id AND e.inclusion_status='included' AND e.archived_at IS NULL)<=1 THEN
    RAISE EXCEPTION 'Keep at least one included Property in this program.';
   END IF;
   UPDATE public.owner_program_properties SET inclusion_status='removed' WHERE program_id=program.id AND property_id=home.id;
   kind:='property_removed'; summary:='Property removed from the program. Its history is preserved.'; previous_value:='included'; new_value:='removed';
  ELSE
   IF enrollment.program_id IS NULL OR enrollment.inclusion_status<>'included' OR enrollment.archived_at IS NOT NULL
    OR home.archived_at IS NOT NULL OR home.owner_record_id IS DISTINCT FROM program.owner_record_id OR home.is_demo IS DISTINCT FROM program.is_demo THEN
    RAISE EXCEPTION 'Confirm closing only for a current canonical Property included in this program.';
   END IF;
   IF _closing_date IS NULL OR NOT isfinite(_closing_date) OR _closing_date>current_date OR (program.started_on IS NOT NULL AND _closing_date>program.started_on) THEN
    RAISE EXCEPTION 'Choose a confirmed closing date no later than today or the existing program start.';
   END IF;
   previous_value:=enrollment.closing_date::text; new_value:=_closing_date::text;
   UPDATE public.owner_program_properties SET closing_date=_closing_date,closing_confirmed=true WHERE program_id=program.id AND property_id=home.id;
   kind:='closing_confirmed'; summary:='Property closing confirmed.';
  END IF;
 ELSIF _action='settings' THEN
  IF _settings IS NULL OR jsonb_typeof(_settings)<>'object' OR NOT(_settings ? 'dfyConfirmed') OR jsonb_typeof(_settings->'dfyConfirmed')<>'boolean'
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(_settings) key WHERE key NOT IN('onboardingLead','operationsLead','dfyConfirmed','internalNotes'))
   OR length(coalesce(_settings->>'onboardingLead',''))>120 OR length(coalesce(_settings->>'operationsLead',''))>120 OR length(coalesce(_settings->>'internalNotes',''))>4000 THEN
   RAISE EXCEPTION 'Provide valid program leads, DFY confirmation and internal notes. Owner identity comes from the canonical Owner record.';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each(_settings) value WHERE key IN('onboardingLead','operationsLead') AND value<>'null'::jsonb
   AND (jsonb_typeof(value)<>'string' OR (value#>>'{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')) THEN RAISE EXCEPTION 'Choose leads from the current staff account list.'; END IF;
  lead_ids:=ARRAY[nullif(_settings->>'onboardingLead','')::uuid,nullif(_settings->>'operationsLead','')::uuid];
  PERFORM a.id FROM auth.users a WHERE a.id=ANY(lead_ids) ORDER BY a.id FOR SHARE NOWAIT;
  PERFORM 1 FROM public.user_roles WHERE user_id=ANY(lead_ids) FOR SHARE NOWAIT;
  IF EXISTS(SELECT 1 FROM unnest(lead_ids) chosen WHERE chosen IS NOT NULL AND NOT EXISTS(SELECT 1 FROM auth.users a WHERE a.id=chosen AND a.deleted_at IS NULL
   AND (a.banned_until IS NULL OR a.banned_until<=now()) AND public.is_internal_staff(a.id))) THEN RAISE EXCEPTION 'Program leads must be current enabled staff accounts.'; END IF;
  SELECT * INTO owner FROM public.property_owners WHERE id=program.owner_record_id;
  UPDATE public.owner_programs SET owner_name=owner.name,owner_email=owner.email,
   onboarding_lead=nullif(trim(_settings->>'onboardingLead'),'')::uuid,operations_lead=nullif(trim(_settings->>'operationsLead'),'')::uuid,
   dfy_confirmed=(_settings->>'dfyConfirmed')::boolean,
   dfy_confirmed_at=CASE WHEN (_settings->>'dfyConfirmed')::boolean THEN coalesce(dfy_confirmed_at,now()) ELSE NULL END,
   internal_notes=nullif(trim(_settings->>'internalNotes'),'') WHERE id=program.id;
  kind:='program_updated'; summary:='Program details updated.';
  detail:=jsonb_build_object('dfyConfirmed',(_settings->>'dfyConfirmed')::boolean,'priorDfyConfirmed',program.dfy_confirmed);
 ELSIF _action='status' THEN
  allowed:=((program.status IN('draft','pending','waiting_for_closing','ready_for_onboarding') AND program.started_on IS NULL
    AND _status IN('draft','pending','waiting_for_closing','ready_for_onboarding'))
   OR (program.status IN('active','target_reached') AND _status='paused')
   OR (program.status='paused' AND program.started_on IS NOT NULL AND _status='active'));
  IF NOT coalesce(allowed,false) THEN RAISE EXCEPTION 'Use the activation or completion checklist for this lifecycle change.'; END IF;
  UPDATE public.owner_programs SET status=_status WHERE id=program.id;
  kind:='status_changed'; summary:='Program status changed.'; previous_value:=program.status; new_value:=_status;
 ELSIF _action='seed_roadmap' THEN
  IF _phase IS NULL OR _phase NOT IN('onboarding','ongoing','all') THEN RAISE EXCEPTION 'Choose a roadmap phase.'; END IF;
  PERFORM 1 FROM public.owner_program_properties e WHERE e.program_id=program.id ORDER BY e.property_id FOR SHARE NOWAIT;
  PERFORM h.id FROM public.properties h JOIN public.owner_program_properties e ON e.property_id=h.id AND e.program_id=program.id
   WHERE e.inclusion_status='included' ORDER BY h.id FOR SHARE OF h NOWAIT;
  IF EXISTS(SELECT 1 FROM public.owner_program_properties e LEFT JOIN public.properties h ON h.id=e.property_id WHERE e.program_id=program.id AND e.inclusion_status='included'
   AND (e.archived_at IS NOT NULL OR e.is_demo IS DISTINCT FROM program.is_demo OR h.id IS NULL OR h.archived_at IS NOT NULL OR h.owner_record_id IS DISTINCT FROM program.owner_record_id OR h.is_demo IS DISTINCT FROM program.is_demo)) THEN
   RAISE EXCEPTION 'Every included Property must match the current canonical Owner and demo mode before releasing activities.';
  END IF;
  SELECT array_agg(e.property_id ORDER BY e.property_id) INTO property_ids FROM public.owner_program_properties e WHERE e.program_id=program.id AND e.inclusion_status='included';
  FOR template IN SELECT * FROM public.owner_task_templates t WHERE t.active AND (_phase='all' OR t.phase=_phase) ORDER BY t.sort_order,t.id FOR SHARE NOWAIT LOOP
   FOREACH target_id IN ARRAY CASE WHEN template.phase='onboarding' AND cardinality(property_ids)>0 THEN property_ids ELSE ARRAY[NULL::uuid] END LOOP
    IF EXISTS(SELECT 1 FROM public.owner_reviews r WHERE r.program_id=program.id AND r.template_id=template.id AND r.property_id IS NOT DISTINCT FROM target_id) THEN CONTINUE; END IF;
    INSERT INTO public.owner_reviews(program_id,template_id,property_id,task_type,phase,stage,title,business_question,recommendation,impact,decision_path,
     owner_action_type,respond_by,status,sort_order,created_by,is_demo)
    VALUES(program.id,template.id,target_id,CASE WHEN target_id IS NULL THEN 'program_wide' ELSE 'property_specific' END,template.phase,template.stage,template.title,
     template.summary,template.summary,template.owner_action,template.decision_path,template.owner_action_type,
     coalesce(program.started_on,current_date)+template.respond_within_days,'prepared',template.sort_order,actor,program.is_demo) RETURNING id INTO review_id;
    IF target_id IS NOT NULL THEN INSERT INTO public.owner_review_properties(review_id,property_id) VALUES(review_id,target_id); END IF;
    added:=added+1;
   END LOOP;
  END LOOP;
  IF added=0 THEN RETURN jsonb_build_object('programId',program.id,'added',0,'reportVersion',program.report_version); END IF;
  kind:='roadmap_seeded'; summary:=added||' owner activities released.'; detail:=jsonb_build_object('phase',_phase,'added',added);
 ELSE RAISE EXCEPTION 'Unknown program action.';
 END IF;
 INSERT INTO public.owner_program_events(program_id,property_id,kind,summary,actor_id,previous_value,new_value,reason,detail)
 VALUES(program.id,CASE WHEN _action IN('add_property','remove_property','confirm_closing') THEN _property_id END,kind,summary,actor,previous_value,new_value,
  CASE WHEN _action='remove_property' THEN trim(_reason) END,detail||jsonb_build_object('reviewedVersion',_expected_version));
 RETURN jsonb_build_object('programId',program.id,'added',added,'reportVersion',(SELECT report_version FROM public.owner_programs WHERE id=program.id));
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'This program or Property is being updated. Refresh and review the current details before saving.';
END $function$;

CREATE OR REPLACE FUNCTION public.activate_owner_program(_program_id uuid, _expected_version uuid, _started_on date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE program public.owner_programs; enrollment public.owner_program_properties; home public.properties;
 confirmed_count integer:=0; first_close date; last_close date; closing_snapshot jsonb:='[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT (coalesce(public.has_role(auth.uid(),'admin'),false) OR coalesce(public.has_role(auth.uid(),'manager'),false) OR coalesce(public.is_onboarding_director(auth.uid()),false) OR private.auto_enrollment_scope(NULL,_program_id,ARRAY['activation'])) THEN
  RAISE EXCEPTION 'Only a supervisor or the Onboarding Director can enable owner participation.';
 END IF;
 SELECT * INTO program FROM public.owner_programs WHERE id=_program_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR _expected_version IS NULL OR program.report_version IS DISTINCT FROM _expected_version THEN
  RAISE EXCEPTION 'The program or its properties changed. Review current details first.';
 END IF;
 IF program.is_demo AND NOT (coalesce(public.has_role(auth.uid(),'admin'),false) OR coalesce(public.is_onboarding_director(auth.uid()),false) OR private.auto_enrollment_scope(NULL,_program_id,ARRAY['activation'])) THEN
  RAISE EXCEPTION 'Only an administrator or the Onboarding Director can enable a demo owner program.';
 END IF;
 IF program.archived_at IS NOT NULL OR program.status NOT IN ('draft','pending','waiting_for_closing','ready_for_onboarding')
  OR program.started_on IS NOT NULL OR program.ends_on IS NOT NULL OR program.activated_at IS NOT NULL OR program.activated_by IS NOT NULL OR program.completed_at IS NOT NULL THEN
  RAISE EXCEPTION 'Participation is already enabled for this program.';
 END IF;
 PERFORM 1 FROM public.property_owners WHERE id=program.owner_record_id AND active FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Participation requires an active canonical Owner.'; END IF;
 FOR enrollment IN SELECT * FROM public.owner_program_properties WHERE program_id=program.id AND inclusion_status='included' AND archived_at IS NULL
  ORDER BY property_id FOR SHARE NOWAIT LOOP
  IF enrollment.is_demo IS DISTINCT FROM program.is_demo THEN
   RAISE EXCEPTION 'Every included Property must match the program demo mode.';
  END IF;
  SELECT * INTO home FROM public.properties WHERE id=enrollment.property_id FOR SHARE NOWAIT;
  IF NOT FOUND OR home.archived_at IS NOT NULL OR home.owner_record_id IS DISTINCT FROM program.owner_record_id OR home.is_demo IS DISTINCT FROM program.is_demo THEN
   RAISE EXCEPTION 'Every included Property must reference this active canonical Owner and match the program demo mode.';
  END IF;
  IF enrollment.closing_date IS NOT NULL AND isfinite(enrollment.closing_date) THEN
   confirmed_count:=confirmed_count+1;
   first_close:=least(coalesce(first_close,enrollment.closing_date),enrollment.closing_date);
   last_close:=greatest(coalesce(last_close,enrollment.closing_date),enrollment.closing_date);
   closing_snapshot:=closing_snapshot||jsonb_build_array(jsonb_build_object('propertyId',home.id,'closingDate',enrollment.closing_date));
  END IF;
 END LOOP;
 IF confirmed_count=0 THEN RAISE EXCEPTION 'Record the expected or actual closing date of an included home first.'; END IF;
 UPDATE public.owner_programs SET started_on=first_close,ends_on=make_date(extract(year from last_close)::int,12,31),status='active',
  activated_at=now(),activated_by=auth.uid() WHERE id=program.id;
 INSERT INTO public.owner_program_events(program_id,kind,summary,actor_id,previous_value,new_value,detail)
 VALUES(program.id,'program_activated','Participation enabled. Each home counts from its confirmed closing through December 31.',auth.uid(),program.status,first_close::text,
  jsonb_build_object('ownerId',program.owner_record_id,'closings',closing_snapshot,'startedOn',first_close,
   'endsOn',make_date(extract(year from last_close)::int,12,31),'reviewedVersion',_expected_version,'rule','per_property_closing_to_dec31'));
 RETURN program.id;
EXCEPTION WHEN lock_not_available THEN
 RAISE EXCEPTION 'This program or Property is being updated. Refresh and try again.';
END $function$;

CREATE OR REPLACE FUNCTION public.staff_link_owner_account(_program_id uuid, _user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE account auth.users; program public.owner_programs; included uuid[];
BEGIN
 IF coalesce(private.is_synthetic_account(),false) THEN RAISE EXCEPTION 'Test accounts cannot link homeowner accounts to real programs.'; END IF;
 IF auth.uid() IS NULL OR NOT (coalesce(public.has_role(auth.uid(),'admin'),false) OR coalesce(public.has_role(auth.uid(),'manager'),false) OR coalesce(public.is_onboarding_director(auth.uid()),false) OR private.auto_enrollment_scope(NULL,_program_id,ARRAY['enrollment','welcome'])) THEN
  RAISE EXCEPTION 'Only a supervisor or the Onboarding Director can link a homeowner account.';
 END IF;
 SELECT * INTO account FROM auth.users WHERE id=_user_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR account.deleted_at IS NOT NULL OR (account.banned_until IS NOT NULL AND account.banned_until>now()) THEN
  RAISE EXCEPTION 'Choose an enabled homeowner account.';
 END IF;
 SELECT * INTO program FROM public.owner_programs WHERE id=_program_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR program.archived_at IS NOT NULL OR program.completed_at IS NOT NULL THEN
  RAISE EXCEPTION 'This program is not available for account linking.';
 END IF;
 IF program.is_demo THEN RAISE EXCEPTION 'Link demo programs through the demo owner action.'; END IF;
 IF program.owner_user_id IS NOT NULL THEN
  IF program.owner_user_id=_user_id THEN RETURN program.id; END IF;
  RAISE EXCEPTION 'This program is already linked to another owner account.';
 END IF;
 PERFORM 1 FROM public.property_owners WHERE id=program.owner_record_id AND active FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Confirm the active canonical Owner first.'; END IF;
 IF EXISTS(SELECT 1 FROM public.owner_programs WHERE owner_user_id=_user_id AND id<>program.id AND archived_at IS NULL) THEN
  RAISE EXCEPTION 'This account is already linked to another program. Add the home to that program instead.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role::text<>'owner') THEN
  RAISE EXCEPTION 'This account has staff access. Homeowner accounts must be separate.';
 END IF;
 SELECT coalesce(array_agg(property_id ORDER BY property_id),'{}') INTO included FROM public.owner_program_properties
  WHERE program_id=program.id AND inclusion_status='included' AND archived_at IS NULL;
 UPDATE public.owner_programs SET owner_user_id=_user_id WHERE id=program.id;
 INSERT INTO public.user_roles(user_id,role) VALUES(_user_id,'owner') ON CONFLICT(user_id,role) DO NOTHING;
 INSERT INTO public.owner_program_events(program_id,kind,summary,actor_id,detail)
 VALUES(program.id,'owner_linked','Staff linked the homeowner''s account to this program.',auth.uid(),
  jsonb_build_object('source','staff_link','linkedUserId',_user_id,'ownerId',program.owner_record_id,'propertyIds',to_jsonb(included)));
 RETURN program.id;
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'This account or program is being updated. Refresh and try again.';
END $function$;

CREATE OR REPLACE FUNCTION public.owner_release_summary(_program_id uuid, _count integer, _property_ids uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prog record; names text[]; homes text; nid uuid;
BEGIN
 PERFORM set_config('resolve.owner_release_batch','off',true);
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.is_onboarding_director(auth.uid()) OR private.auto_enrollment_scope(NULL,_program_id,ARRAY['operating'])) THEN
  RAISE EXCEPTION 'Only an Admin or Onboarding Director can release Opportunities.';
 END IF;
 IF coalesce(_count,0)<=0 THEN RETURN NULL; END IF;
 SELECT p.* INTO prog FROM owner_programs p JOIN property_owners o ON o.id=p.owner_record_id AND o.active
 WHERE p.id=_program_id AND (p.status = 'pending' OR private.owner_program_live(p.status)) AND p.archived_at IS NULL AND NOT p.is_demo;
 IF NOT FOUND OR prog.owner_user_id IS NULL THEN RETURN NULL; END IF;
 SELECT array_agg(public.format_property_label(to_jsonb(h))->>'primary' ORDER BY h.name) INTO names
 FROM properties h JOIN owner_program_properties e ON e.property_id=h.id AND e.program_id=prog.id AND e.inclusion_status='included'
 WHERE NOT h.is_demo AND (_property_ids IS NULL OR h.id=ANY(_property_ids));
 homes := CASE WHEN coalesce(array_length(names,1),0)=0 THEN 'your home'
               WHEN array_length(names,1)=1 THEN names[1]
               ELSE array_to_string(names[1:array_length(names,1)-1],', ')||' and '||names[array_length(names,1)] END;
 INSERT INTO owner_notifications(program_id,owner_user_id,review_id,ticket_id,kind,priority,title,body,action_path,email_status,sms_status)
 VALUES(prog.id,prog.owner_user_id,NULL,NULL,'review_batch_ready','p3','Your Active Owner activities are ready',
   format('We added %s %s to your portal for %s. Open your portal to see what''s next. You can work them anytime.',
           _count, CASE WHEN _count=1 THEN 'activity' ELSE 'activities' END, homes),
   '/owner',CASE WHEN prog.notify_email THEN 'pending' ELSE 'skipped' END,'skipped')
 RETURNING id INTO nid;
 RETURN nid;
END $function$;

CREATE OR REPLACE FUNCTION public.enroll_active_owner(_property_id uuid, _owner_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb; pid uuid; program public.owner_programs; account_email text; activated boolean := false;
  welcome_id uuid;
BEGIN
  IF NOT (private.is_active_owner_authority(auth.uid()) OR private.auto_enrollment_scope(_property_id,NULL,ARRAY['welcome'])) THEN
    RAISE EXCEPTION 'Only the Onboarding Director or a Platform Owner can set up an Active Owner.';
  END IF;
  IF coalesce(private.is_synthetic_account(), false)
     AND NOT EXISTS (SELECT 1 FROM public.properties WHERE id=_property_id AND is_demo IS TRUE) THEN
    RAISE EXCEPTION 'Test accounts can only set up Active Owner on demo homes.';
  END IF;
  SELECT email INTO account_email FROM auth.users WHERE id=_owner_user_id AND deleted_at IS NULL;
  IF account_email IS NULL THEN RAISE EXCEPTION 'Choose an enabled homeowner account.'; END IF;
  r := public.create_owner_program(_property_id);
  pid := (r->>'programId')::uuid;
  SELECT * INTO program FROM public.owner_programs WHERE id=pid;
  IF program.owner_user_id IS DISTINCT FROM _owner_user_id THEN
    IF program.is_demo THEN
      PERFORM public.link_demo_owner_account(pid, _owner_user_id, 'Active Owner setup');
    ELSE
      PERFORM public.staff_link_owner_account(pid, _owner_user_id);
    END IF;
    SELECT * INTO program FROM public.owner_programs WHERE id=pid;
  END IF;
  INSERT INTO public.owner_welcome_messages(program_id, owner_user_id, property_id, recipient, status, queued_by, is_demo)
  VALUES (pid, _owner_user_id, _property_id, account_email, CASE WHEN program.is_demo THEN 'held_demo' ELSE 'queued' END, auth.uid(), program.is_demo)
  ON CONFLICT (program_id, owner_user_id) DO NOTHING RETURNING id INTO welcome_id;
  IF welcome_id IS NOT NULL THEN
    INSERT INTO public.owner_program_events(program_id, property_id, kind, summary, actor_id, detail)
    VALUES (pid, _property_id, 'welcome_queued', 'Welcome email queued after Active Owner setup.', auth.uid(),
      jsonb_build_object('welcomeId', welcome_id, 'demo', program.is_demo));
  END IF;
  RETURN jsonb_build_object('programId', pid, 'alreadyEnrolled', coalesce((r->>'alreadyExists')::boolean,false),
    'participationOpen', coalesce((public.owner_hours_eligibility(pid)->>'eligible')::boolean,false), 'activatedNow', activated, 'welcomeQueued', welcome_id IS NOT NULL);
END $function$;


CREATE FUNCTION public.active_owner_auto_enrollment_step(_actor_id uuid,_request_id uuid,_step text,_input jsonb,_account_id uuid DEFAULT NULL::uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE prior_claims text:=current_setting('request.jwt.claims',true); prior_sub text:=current_setting('request.jwt.claim.sub',true); result jsonb; home public.properties;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Automatic Active Owner setup runs only on the server.' USING ERRCODE='42501'; END IF;
 IF _actor_id IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=_actor_id AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<=now()))
 OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor_id)
 OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor_id AND role::text IN ('owner','vendor')) THEN RAISE EXCEPTION 'Automatic Active Owner setup needs an enabled staff account.'; END IF;
 IF _request_id IS NULL OR _input IS NULL OR jsonb_typeof(_input)<>'object' OR _step NOT IN ('prepare','account','enrollment','closing','activation','onboarding','operating','welcome') THEN RAISE EXCEPTION 'Invalid automatic enrollment checkpoint.'; END IF;
 SELECT * INTO home FROM properties WHERE id=(_input->>'propertyId')::uuid FOR UPDATE;
 IF NOT FOUND OR home.archived_at IS NOT NULL OR home.owner_record_id IS DISTINCT FROM (_input->>'ownerRecordId')::uuid THEN RAISE EXCEPTION 'The automatic enrollment home changed.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM onboarding_projects p WHERE p.property_id=home.id AND p.status<>'cancelled'
   AND (p.owner_type='Active Owner' OR 'active_owner'=ANY(p.modules)))
 AND NOT (home.created_by=_actor_id AND home.lifecycle_status='onboarding') THEN RAISE EXCEPTION 'This home has not been selected for Active Owner setup.'; END IF;
 INSERT INTO active_owner_enrollment_contexts(transaction_id,actor_id,property_id,request_id,step,input,account_id) VALUES(txid_current(),_actor_id,home.id,_request_id,_step,_input,_account_id);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',_actor_id::text,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',_actor_id::text,true);
 result:=public.active_owner_enrollment_step(_request_id,_step,_input,_account_id);
 DELETE FROM active_owner_enrollment_contexts WHERE transaction_id=txid_current();
 PERFORM set_config('request.jwt.claims',coalesce(prior_claims,''),true); PERFORM set_config('request.jwt.claim.sub',coalesce(prior_sub,''),true);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.active_owner_auto_enrollment_step(uuid,uuid,text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.active_owner_auto_enrollment_step(uuid,uuid,text,jsonb,uuid) TO service_role;

CREATE TABLE public.active_owner_setup_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id),
  kind text NOT NULL CHECK (kind IN ('add_email','add_closing','needs_attention')),
  audience text NOT NULL CHECK (audience IN ('person','director_and_admin')),
  assigned_to uuid,
  route_reason text,
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 300),
  detail text CHECK (detail IS NULL OR length(detail) <= 1000),
  link_path text NOT NULL CHECK (link_path LIKE '/%'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  source text NOT NULL,
  actor_id uuid,
  request_id uuid,
  request_input jsonb,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_attempt_at timestamptz,
  close_reason text,
  closed_at timestamptz,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status='open' AND closed_at IS NULL) OR (status='closed' AND closed_at IS NOT NULL)),
  CHECK (audience='director_and_admin' OR assigned_to IS NOT NULL)
);
GRANT SELECT ON public.active_owner_setup_items TO authenticated;
GRANT ALL ON public.active_owner_setup_items TO service_role;
CREATE UNIQUE INDEX active_owner_setup_items_one_open ON public.active_owner_setup_items(property_id, kind) WHERE status='open';
CREATE INDEX active_owner_setup_items_property ON public.active_owner_setup_items(property_id);
CREATE INDEX active_owner_setup_items_assignee_open ON public.active_owner_setup_items(assigned_to) WHERE status='open';
ALTER TABLE public.active_owner_setup_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY active_owner_setup_items_read ON public.active_owner_setup_items FOR SELECT TO authenticated
  USING (assigned_to = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin'))
    OR (audience='director_and_admin' AND (select public.is_onboarding_director((select auth.uid())))));

INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label,reason,after_value)
VALUES('98bd6696-4018-4965-b645-0471c5ae3925','Admin','ao_auto_enroll.apply','function','automatic Active Owner enrollment','Finish automatic enrollment through target-bound canonical checkpoints; global Director helpers unchanged.',jsonb_build_object('roleHelpersChanged',false,'liveHomesRewritten',0));
