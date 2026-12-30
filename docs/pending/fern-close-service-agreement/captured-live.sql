-- Captured live definitions for isolated practice only. Do not apply this file to live data.
-- Live hashes on Dec 30, 2026:
-- private.owner_lifecycle_staff(boolean): supporting staff check
-- private.guard_owner_lifecycle_writes(): 8957c4a29dc1fb541772ec12c3bfa63b
-- public.notify_owner_of_review(): 6df7443f26c1a836f752b0997205753c
-- public.close_owner_opportunity(uuid,timestamp with time zone,text): a384d1833a7d9daba4710550d05d7053

CREATE OR REPLACE FUNCTION private.owner_lifecycle_staff(_supervisor boolean DEFAULT true)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE actor uuid:=auth.uid(); BEGIN
 PERFORM 1 FROM auth.users WHERE id=actor AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<=now()) FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'An enabled staff account is required.'; END IF;
 PERFORM 1 FROM public.user_roles WHERE user_id=actor FOR SHARE NOWAIT;
 IF (_supervisor AND NOT(coalesce(public.has_role(actor,'admin'),false) OR coalesce(public.has_role(actor,'manager'),false) OR coalesce(public.is_onboarding_director(actor),false)))
  OR (NOT _supervisor AND NOT coalesce(public.is_internal_staff(actor),false)) THEN RAISE EXCEPTION 'You do not have access to manage this owner program.'; END IF;
 RETURN actor;
END $function$;

CREATE OR REPLACE FUNCTION private.guard_owner_lifecycle_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE trusted boolean:=current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.change_owner_program(uuid,uuid,text,uuid,date,jsonb,text,text,text)'::regprocedure);
 changed boolean; review public.owner_reviews;
 wording_keys text[]:=ARRAY['title','business_question','recommendation','evidence','impact','outcome','photos','attachment_path','owner_action_type','decision_path']; BEGIN
 IF TG_TABLE_NAME='owner_programs' THEN
  IF TG_OP='UPDATE' AND OLD.completion_report IS NOT NULL AND (NEW.completion_report IS DISTINCT FROM OLD.completion_report OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
   OR NEW.completed_by IS DISTINCT FROM OLD.completed_by OR NEW.status IS DISTINCT FROM OLD.status) THEN RAISE EXCEPTION 'The saved closeout report and completed lifecycle are immutable.'; END IF;
  IF TG_OP='UPDATE' AND (NEW.owner_record_id IS DISTINCT FROM OLD.owner_record_id OR NEW.property_id IS DISTINCT FROM OLD.property_id OR NEW.is_demo IS DISTINCT FROM OLD.is_demo)
   AND (OLD.owner_record_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.owner_program_events e WHERE e.program_id=OLD.id)) THEN RAISE EXCEPTION 'Preserve the program canonical Owner, original Property and demo identity.'; END IF;
  IF TG_OP='UPDATE' THEN
   changed:=(to_jsonb(NEW)-ARRAY['updated_at','report_version','last_owner_activity_at','notify_email','notify_sms_p1','notify_push','owner_phone','owner_user_id'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['updated_at','report_version','last_owner_activity_at','notify_email','notify_sms_p1','notify_push','owner_phone','owner_user_id']);
  ELSE changed:=true; END IF;
  IF TG_OP='DELETE' AND NOT(OLD.is_demo AND trusted AND coalesce(public.has_role(auth.uid(),'admin'),false)) THEN RAISE EXCEPTION 'Retain program history; archive through a reviewed lifecycle action.'; END IF;
  IF changed AND NOT trusted THEN RAISE EXCEPTION 'Change owner program lifecycle and setup through the checked atomic actions.'; END IF;
 ELSIF TG_TABLE_NAME='owner_program_properties' THEN
  IF TG_OP='UPDATE' AND (NEW.program_id IS DISTINCT FROM OLD.program_id OR NEW.property_id IS DISTINCT FROM OLD.property_id OR NEW.is_demo IS DISTINCT FROM OLD.is_demo) THEN RAISE EXCEPTION 'Enrollment identity is immutable. Retain its history.'; END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Remove enrollment without deleting its history.'; END IF;
  IF NOT trusted THEN RAISE EXCEPTION 'Change owner enrollment through the checked atomic actions.'; END IF;
 ELSIF TG_TABLE_NAME='owner_reviews' THEN
  IF TG_OP='UPDATE' AND NEW.auto_ticket IS DISTINCT FROM OLD.auto_ticket THEN RAISE EXCEPTION 'Preserve the published opportunity source and revision model.'; END IF;
  -- The checked Task send may append its staff note and reopen its own linked card.
  -- Title and all other published wording remain immutable.
  IF TG_OP='UPDATE' AND trusted AND current_setting('resolve.owner_task_card_send', true)='on'
   AND OLD.onboarding_task_id IS NOT NULL THEN
    wording_keys:=array_remove(array_remove(wording_keys,'recommendation'),'outcome');
  END IF;
  -- Manual/roadmap content is published on insertion and has no revision editor.
  -- Automatic Ticket projections retain their separate immutable update receipts.
  -- ao-guard-engine-fix: the Active Owner card engine (ao_unlock, ao_process_clocks) may set the description and
  -- outcome of the owner item it owns. Only inside those steps (flag set there, transaction-local), only as the
  -- trusted owner, only for an item linked to a home plan card. Every other path and field is checked as before.
  IF TG_OP='UPDATE' AND trusted AND current_setting('resolve.ao_engine_item_update', true)='on'
   AND EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.owner_review_id=OLD.id) THEN
   wording_keys:=array_remove(array_remove(wording_keys,'recommendation'),'outcome');
  END IF;
  IF TG_OP='UPDATE' AND NOT OLD.auto_ticket AND (
   (SELECT jsonb_object_agg(key,value) FROM jsonb_each(to_jsonb(NEW)) WHERE key=ANY(wording_keys))
   IS DISTINCT FROM
   (SELECT jsonb_object_agg(key,value) FROM jsonb_each(to_jsonb(OLD)) WHERE key=ANY(wording_keys))
  ) THEN RAISE EXCEPTION 'Published manual opportunity context is immutable. Preserve the narrative the owner reviewed.'; END IF;
  IF TG_OP IN('UPDATE','DELETE') AND (OLD.responded_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.owner_time_entries t WHERE t.review_id=OLD.id)) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Retain the opportunity and its participation history.'; END IF;
   IF NEW.program_id IS DISTINCT FROM OLD.program_id OR NEW.property_id IS DISTINCT FROM OLD.property_id OR NEW.ticket_id IS DISTINCT FROM OLD.ticket_id
    OR NEW.onboarding_task_id IS DISTINCT FROM OLD.onboarding_task_id OR NEW.template_id IS DISTINCT FROM OLD.template_id OR NEW.is_demo IS DISTINCT FROM OLD.is_demo THEN
    RAISE EXCEPTION 'The source and Property identity of participated opportunities are immutable.';
   END IF;
  END IF;
  IF NOT trusted THEN RAISE EXCEPTION 'Change owner opportunities through the checked atomic actions.'; END IF;
 ELSIF TG_TABLE_NAME='owner_review_properties' THEN
  SELECT * INTO review FROM public.owner_reviews WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.review_id ELSE NEW.review_id END;
  IF review.responded_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.owner_time_entries t WHERE t.review_id=OLD.id) THEN
   IF TG_OP<>'INSERT' OR NOT EXISTS(SELECT 1 FROM public.owner_review_properties p WHERE p.review_id=NEW.review_id AND p.property_id=NEW.property_id) THEN
    RAISE EXCEPTION 'Retain the Property links of participated opportunities.';
   END IF;
  END IF;
  IF NOT trusted THEN RAISE EXCEPTION 'Change opportunity Property links through the checked atomic actions.'; END IF;
 ELSE
  IF TG_OP IN('UPDATE','DELETE') THEN RAISE EXCEPTION 'Owner program history is immutable.'; END IF;
  IF NEW.kind IN('program_created','property_added','property_removed','closing_confirmed','program_updated','status_changed','roadmap_seeded','opportunity_created','opportunity_closed','program_completed','program_activated')
   AND NOT trusted THEN RAISE EXCEPTION 'Record lifecycle history through the checked atomic action.'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.notify_owner_of_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prog record; home_id uuid;
BEGIN
 IF NEW.status<>'awaiting_owner' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='awaiting_owner' THEN RETURN NEW; END IF;
 IF coalesce(current_setting('resolve.owner_release_batch', true),'')='on' THEN RETURN NEW; END IF;
 SELECT p.* INTO prog FROM public.owner_programs p JOIN public.property_owners o ON o.id=p.owner_record_id AND o.active
 WHERE p.id=NEW.program_id AND (p.status = 'pending' OR private.owner_program_live(p.status)) AND p.archived_at IS NULL AND p.is_demo=coalesce(NEW.is_demo,false);
 IF NOT FOUND THEN RETURN NEW; END IF;
 home_id := NEW.property_id;
 IF NEW.ticket_id IS NOT NULL THEN
    SELECT property_id INTO home_id FROM public.tickets WHERE id=NEW.ticket_id AND is_demo=prog.is_demo;
   IF NOT FOUND OR home_id IS NULL OR home_id IS DISTINCT FROM NEW.property_id THEN RETURN NEW; END IF;
 END IF;
 IF home_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.properties h JOIN public.owner_program_properties e ON e.property_id=h.id
   WHERE h.id=home_id AND h.owner_record_id=prog.owner_record_id AND h.is_demo=prog.is_demo
     AND e.program_id=prog.id AND e.inclusion_status='included'
 ) THEN RETURN NEW; END IF;
 INSERT INTO public.owner_notifications(program_id,owner_user_id,review_id,ticket_id,kind,priority,title,body,action_path,email_status,sms_status,is_demo)
 VALUES(prog.id,prog.owner_user_id,NEW.id,NEW.ticket_id,'review_ready','p3','Participation opportunity ready',
    'Open your owner portal to review the opportunity and whether an owner response is required.',
   '/owner',CASE WHEN prog.notify_email AND NOT prog.is_demo THEN 'pending' ELSE 'skipped' END,'skipped',prog.is_demo);
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.close_owner_opportunity(_review_id uuid, _expected_updated_at timestamp with time zone, _reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE review public.owner_reviews; program public.owner_programs;
BEGIN
 PERFORM private.owner_lifecycle_staff(false);
 IF length(trim(coalesce(_reason,''))) NOT BETWEEN 3 AND 500 THEN
  RAISE EXCEPTION 'Explain why this participation opportunity is being withdrawn.';
 END IF;
 SELECT p.* INTO program FROM public.owner_programs p
 JOIN public.owner_reviews r ON r.program_id=p.id WHERE r.id=_review_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'This opportunity is not available.'; END IF;
 SELECT * INTO program FROM public.owner_programs WHERE id=program.id FOR UPDATE NOWAIT;
 IF NOT FOUND OR program.archived_at IS NOT NULL OR program.status IN ('closed','completed') THEN
  RAISE EXCEPTION 'This participation program is no longer open for changes.';
 END IF;
 IF program.is_demo AND NOT coalesce(public.has_role(auth.uid(),'admin'),false) THEN RAISE EXCEPTION 'Only an administrator may change a demo program.'; END IF;
 PERFORM 1 FROM public.property_owners WHERE id=program.owner_record_id AND active FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'This program needs an active canonical Owner.'; END IF;
 SELECT * INTO review FROM public.owner_reviews WHERE id=_review_id AND program_id=program.id FOR UPDATE NOWAIT;
 IF NOT FOUND OR _expected_updated_at IS NULL OR review.updated_at IS DISTINCT FROM _expected_updated_at THEN
  RAISE EXCEPTION 'The opportunity changed. Refresh before closing it.';
 END IF;
 IF review.is_demo IS DISTINCT FROM program.is_demo THEN RAISE EXCEPTION 'This opportunity does not match its program.'; END IF;
 IF review.auto_ticket OR review.ticket_id IS NOT NULL THEN
  RAISE EXCEPTION 'Ticket opportunities stay available for owner review and participation; they cannot be withdrawn manually.';
 END IF;
 IF review.status='answered' OR review.responded_at IS NOT NULL THEN
  RAISE EXCEPTION 'This opportunity already has an owner response and stays in the owner''s record.';
 END IF;
 IF review.status='closed' THEN RAISE EXCEPTION 'This opportunity is already closed.'; END IF;
 UPDATE public.owner_reviews SET status='closed',closed_at=now(),updated_at=clock_timestamp() WHERE id=review.id;
 INSERT INTO public.owner_program_events(program_id,property_id,review_id,kind,summary,actor_id,reason,previous_value,new_value)
 VALUES(program.id,review.property_id,review.id,'opportunity_closed','Participation opportunity withdrawn by staff.',
  auth.uid(),trim(_reason),review.status,'closed');
 RETURN review.id;
EXCEPTION WHEN lock_not_available THEN
 RAISE EXCEPTION 'This opportunity is being updated. Refresh and try closing it again.';
END $function$;
