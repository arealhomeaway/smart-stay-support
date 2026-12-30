-- Apply only after the exact words: Approved: apply property-delete-fell-through
-- Lets the Admin, Director of Operations and Director of Onboarding delete an Onboarding home whose Status is
-- Contract Fell Through, even when it has an OwnerRez ID, an empty budget or an unused Active Owner enrollment.
-- Every other home keeps today's rules. This file deletes no home and sends nothing.
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('private.guard_owner_lifecycle_writes'::regproc))<>'8957c4a29dc1fb541772ec12c3bfa63b'
 OR md5(pg_get_functiondef('public.check_onboarding_property_delete'::regproc))<>'95c3328c5d4901d28c4e456b4e3cdbb6'
 OR md5(pg_get_functiondef('public.delete_onboarding_property'::regproc))<>'8226eae40334ac93bf0950e1988036d4'
 OR md5(pg_get_functiondef('private.block_owner_closing_update_event_change'::regproc))<>'0605f2d2f26582a4c9273c11fc19eda0'
 OR md5(pg_get_functiondef('private.block_property_label_event_change'::regproc))<>'6ef4a031562c9cb537e010d8814d79a4'
 OR md5(pg_get_functiondef('private.guard_owner_closing_update'::regproc))<>'d59c9b64360912d2d4ab7a815e9f8bee'
 THEN RAISE EXCEPTION 'A live rule changed since this was reviewed. Nothing was applied.'; END IF;
END $pre$;

-- Permanent copy of every record a fell-through deletion removes or unlinks. Written only by the checked delete.
CREATE TABLE public.property_deletion_records(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 deletion_id uuid NOT NULL,
 former_property_id uuid NOT NULL,
 former_address text NOT NULL,
 former_program_id uuid,
 source_table text NOT NULL,
 outcome text NOT NULL CHECK(outcome IN('removed','kept_unlinked')),
 record jsonb NOT NULL,
 recorded_by uuid,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.property_deletion_records TO authenticated;
GRANT SELECT ON public.property_deletion_records TO service_role;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.property_deletion_records FROM anon,authenticated,service_role;
REVOKE ALL ON public.property_deletion_records FROM anon;
ALTER TABLE public.property_deletion_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin and Directors read deletion records" ON public.property_deletion_records FOR SELECT TO authenticated
 USING ((SELECT public.can_delete_onboarding_property()) AND NOT coalesce((SELECT private.is_synthetic_account()),false));
CREATE INDEX property_deletion_records_deletion_idx ON public.property_deletion_records(deletion_id);
CREATE INDEX property_deletion_records_home_idx ON public.property_deletion_records(former_property_id,source_table);
COMMENT ON TABLE public.property_deletion_records IS 'Append-only copy of records removed or unlinked when a fell-through Onboarding home is deleted. Credentials are never copied.';
CREATE FUNCTION private.block_property_deletion_record_change() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN RAISE EXCEPTION 'Property deletion records are permanent.'; END $function$;
CREATE TRIGGER property_deletion_records_append_only BEFORE UPDATE OR DELETE ON public.property_deletion_records
 FOR EACH ROW EXECUTE FUNCTION private.block_property_deletion_record_change();

-- True only when every onboarding project for the home says Contract Fell Through.
CREATE FUNCTION private.property_fell_through(_property_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT EXISTS(SELECT 1 FROM public.onboarding_projects j WHERE j.property_id=_property_id)
  AND NOT EXISTS(SELECT 1 FROM public.onboarding_projects j WHERE j.property_id=_property_id AND j.project_status IS DISTINCT FROM 'Contract Fell Through')
$function$;

-- A budget with no lines, changes, approval, amounts or notes is an empty shell, not a Finance record.
CREATE FUNCTION private.fell_through_budget_empty(_property_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT NOT EXISTS(SELECT 1 FROM public.onboarding_budgets b
  WHERE (b.property_id=_property_id OR b.project_id IN(SELECT id FROM public.onboarding_projects WHERE property_id=_property_id))
  AND (b.approved_amount IS NOT NULL OR b.approved_at IS NOT NULL OR nullif(btrim(b.notes),'') IS NOT NULL OR b.property_id IS DISTINCT FROM _property_id
   OR EXISTS(SELECT 1 FROM public.onboarding_budget_lines l WHERE l.budget_id=b.id) OR EXISTS(SELECT 1 FROM public.onboarding_budget_changes h WHERE h.budget_id=b.id)))
$function$;

-- Families the release step below handles itself. Anything not listed still stops the delete.
CREATE FUNCTION private.fell_through_tables() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $function$ SELECT ARRAY[
 'owner_programs','owner_program_properties','owner_program_events','owner_welcome_messages',
 'ao_home_plan_cards','ao_home_plan_settings','ao_home_plan_settings_history','ao_hours_report_homes','ao_hours_report_holds',
 'ao_daily_email_items','active_owner_setup_items','active_owner_enrollment_runs','onboarding_budgets',
 'pid_sync_review_items','property_pid_extra_fields',
 'breezeway_work_orders','breezeway_work_order_photos','breezeway_bridge_records','arrival_reservations']::text[] $function$;

CREATE OR REPLACE FUNCTION private.guard_owner_lifecycle_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE trusted boolean:=current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.change_owner_program(uuid,uuid,text,uuid,date,jsonb,text,text,text)'::regprocedure);
 changed boolean; review public.owner_reviews;
 wording_keys text[]:=ARRAY['title','business_question','recommendation','evidence','impact','outcome','photos','attachment_path','owner_action_type','decision_path']; BEGIN
 -- property-delete-fell-through: only inside the checked Delete property action for this exact home
 -- (transaction-local marker + trusted owner). Every other path is checked as before.
 IF trusted AND nullif(current_setting('resolve.fell_through_release',true),'') IS NOT NULL THEN
  IF TG_TABLE_NAME='owner_program_events' THEN
   IF TG_OP='UPDATE' AND OLD.property_id::text=current_setting('resolve.fell_through_release',true) AND NEW.property_id IS NULL
    AND (to_jsonb(NEW)-'property_id') IS NOT DISTINCT FROM (to_jsonb(OLD)-'property_id') THEN RETURN NEW; END IF;
  ELSIF TG_TABLE_NAME='owner_program_properties' THEN
   IF TG_OP='DELETE' THEN
    IF OLD.property_id::text=current_setting('resolve.fell_through_release',true) AND OLD.inclusion_status IS DISTINCT FROM 'included'
     AND EXISTS(SELECT 1 FROM public.property_deletion_records k WHERE k.source_table='owner_program_properties' AND k.former_property_id=OLD.property_id AND k.record->>'id'=OLD.id::text) THEN RETURN OLD; END IF;
   END IF;
  ELSIF TG_TABLE_NAME='owner_programs' THEN
   IF TG_OP='UPDATE' AND OLD.property_id::text=current_setting('resolve.fell_through_release',true)
    AND (to_jsonb(NEW)-ARRAY['property_id','updated_at','report_version']) IS NOT DISTINCT FROM (to_jsonb(OLD)-ARRAY['property_id','updated_at','report_version'])
    AND EXISTS(SELECT 1 FROM public.owner_program_properties e WHERE e.program_id=OLD.id AND e.property_id=NEW.property_id AND e.inclusion_status='included' AND e.archived_at IS NULL) THEN RETURN NEW; END IF;
  END IF;
 END IF;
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
END $function$
;

CREATE OR REPLACE FUNCTION private.block_owner_closing_update_event_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- property-delete-fell-through: only the checked Delete property action, only this exact home, only after its permanent copy.
  IF TG_OP='DELETE' AND nullif(current_setting('resolve.fell_through_release',true),'') IS NOT NULL
   AND current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.delete_onboarding_property(uuid,text,text)'::regprocedure) THEN
   IF OLD.property_id::text=current_setting('resolve.fell_through_release',true) AND EXISTS(SELECT 1 FROM public.property_deletion_records k
     WHERE k.source_table='owner_closing_update_events' AND k.former_property_id=OLD.property_id AND k.record->>'id'=OLD.id::text) THEN RETURN OLD; END IF;
  END IF;
  RAISE EXCEPTION 'Owner update history is kept and cannot be changed.';
END $function$
;

CREATE OR REPLACE FUNCTION private.block_property_label_event_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- property-delete-fell-through: only the checked Delete property action, only this exact home, only after its permanent copy.
  IF TG_OP='DELETE' AND nullif(current_setting('resolve.fell_through_release',true),'') IS NOT NULL
   AND current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.delete_onboarding_property(uuid,text,text)'::regprocedure) THEN
   IF OLD.property_id::text=current_setting('resolve.fell_through_release',true) AND EXISTS(SELECT 1 FROM public.property_deletion_records k
     WHERE k.source_table='property_label_events' AND k.former_property_id=OLD.property_id AND k.record->>'id'=OLD.id::text) THEN RETURN OLD; END IF;
  END IF;
  RAISE EXCEPTION 'Label history cannot be changed or removed.';
END $function$
;

CREATE OR REPLACE FUNCTION private.guard_owner_closing_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- property-delete-fell-through: only the checked Delete property action, only this exact home, only after its permanent copy.
  IF TG_OP='DELETE' AND nullif(current_setting('resolve.fell_through_release',true),'') IS NOT NULL
   AND current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.delete_onboarding_property(uuid,text,text)'::regprocedure) THEN
   IF OLD.property_id::text=current_setting('resolve.fell_through_release',true) AND EXISTS(SELECT 1 FROM public.property_deletion_records k
     WHERE k.source_table='owner_closing_updates' AND k.former_property_id=OLD.property_id AND k.record->>'id'=OLD.id::text) THEN RETURN OLD; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Owner updates are kept as history and cannot be removed.'; END IF;
  IF OLD.status IN ('sent', 'test_sent', 'missed', 'failed', 'held') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'This owner update is final (%).', OLD.status;
  END IF;
  IF OLD.status = 'sending' AND NEW.status NOT IN ('sending', 'sent', 'test_sent', 'failed') THEN
    RAISE EXCEPTION 'This owner update is being sent.';
  END IF;
  IF OLD.status IN ('sent', 'test_sent') AND (NEW.sent_subject IS DISTINCT FROM OLD.sent_subject
       OR NEW.sent_body IS DISTINCT FROM OLD.sent_body OR NEW.sent_at IS DISTINCT FROM OLD.sent_at) THEN
    RAISE EXCEPTION 'A sent owner update cannot be changed.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$
;

-- Runs inside delete_onboarding_property only. Copies first, then takes the home out of the homeowner's program through the
-- existing remove action, moves the program's main home, keeps shared history unlinked, and removes this home's own rows.
CREATE FUNCTION private.release_fell_through_home(_property_id uuid,_deletion_id uuid,_address text,_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
DECLARE prog public.owner_programs; next_home uuid; tab text; scope jsonb; link record; n bigint; kept jsonb:='{}'; removed jsonb:='{}'; programs uuid[]:='{}'; notices bigint; welcomes bigint;
 keep_tabs text[]:=ARRAY['owner_program_events','owner_welcome_messages','breezeway_work_orders','breezeway_work_order_photos','breezeway_bridge_records','arrival_reservations'];
 history_tabs text[]:=ARRAY['owner_closing_update_events','owner_closing_updates','property_label_events']; -- already copied with the home's own records
 drop_tabs text[]:=ARRAY['ao_home_plan_cards','ao_home_plan_settings_history','ao_home_plan_settings','ao_hours_report_homes','ao_hours_report_holds','active_owner_setup_items','active_owner_enrollment_runs','onboarding_budgets','pid_sync_review_items','property_pid_extra_fields','owner_program_properties'];
BEGIN
 IF NOT public.can_delete_onboarding_property() OR NOT private.property_fell_through(_property_id) THEN
  RAISE EXCEPTION 'Delete an onboarding home through its checked Delete property action.' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO notices FROM owner_notifications; SELECT count(*) INTO welcomes FROM owner_welcome_messages;
 scope:=public.property_delete_scope(_property_id);
 -- 1. Permanent copies, before anything moves. Door, lock and login records are never copied.
 FOREACH tab IN ARRAY public.property_delete_tables() LOOP
  IF tab IN('property_credentials','credential_intake_queue','credential_access_log') OR to_regclass('public.'||tab) IS NULL THEN CONTINUE; END IF;
  EXECUTE format('INSERT INTO property_deletion_records(deletion_id,former_property_id,former_address,source_table,outcome,record,recorded_by)
   SELECT $1,$2,$3,%L,''removed'',to_jsonb(t),auth.uid() FROM public.%I t WHERE t.ctid::text IN(SELECT jsonb_array_elements_text($4))',tab,tab) USING _deletion_id,_property_id,_address,scope->tab;
 END LOOP;
 INSERT INTO property_deletion_records(deletion_id,former_property_id,former_address,source_table,outcome,record,recorded_by)
  SELECT _deletion_id,_property_id,_address,'ao_daily_email_items','removed',to_jsonb(d),auth.uid() FROM ao_daily_email_items d
  WHERE d.notification_id IN(SELECT o.id FROM owner_notifications o WHERE o.ctid::text IN(SELECT jsonb_array_elements_text(scope->'owner_notifications')));
 FOREACH tab IN ARRAY drop_tabs||keep_tabs LOOP
  EXECUTE format('INSERT INTO property_deletion_records(deletion_id,former_property_id,former_address,former_program_id,source_table,outcome,record,recorded_by)
   SELECT $1,$2,$3,(to_jsonb(t)->>''program_id'')::uuid,%L,%L,to_jsonb(t),auth.uid() FROM public.%I t WHERE t.property_id=$2',tab,CASE WHEN tab=ANY(keep_tabs) THEN 'kept_unlinked' ELSE 'removed' END,tab) USING _deletion_id,_property_id,_address;
 END LOOP;
 INSERT INTO property_deletion_records(deletion_id,former_property_id,former_address,former_program_id,source_table,outcome,record,recorded_by)
  SELECT _deletion_id,_property_id,_address,op.id,'owner_programs','kept_unlinked',to_jsonb(op),auth.uid() FROM owner_programs op WHERE op.property_id=_property_id;
 -- 2. The program and its other homes stay. The existing remove action writes the program history.
 FOR link IN SELECT DISTINCT e.program_id,e.inclusion_status FROM owner_program_properties e WHERE e.property_id=_property_id LOOP
  programs:=programs||link.program_id;
  IF link.inclusion_status='included' THEN
   SELECT * INTO prog FROM owner_programs WHERE id=link.program_id;
   PERFORM public.change_owner_program(prog.id,prog.report_version,'remove_property',_property_id,NULL,NULL,NULL,left('Contract fell through. '||_reason,500));
  END IF;
 END LOOP;
 PERFORM set_config('resolve.fell_through_release',_property_id::text,true);
 FOR prog IN SELECT * FROM owner_programs WHERE property_id=_property_id LOOP
  SELECT e.property_id INTO next_home FROM owner_program_properties e WHERE e.program_id=prog.id AND e.property_id<>_property_id AND e.inclusion_status='included' AND e.archived_at IS NULL
   ORDER BY e.closing_date NULLS LAST,e.created_at,e.property_id LIMIT 1;
  IF next_home IS NULL THEN RAISE EXCEPTION 'This is the only home in the homeowner''s Active Owner program. Nothing was removed.'; END IF;
  UPDATE owner_programs SET property_id=next_home WHERE id=prog.id;
  INSERT INTO owner_program_events(program_id,property_id,kind,summary,actor_id,reason,detail)
   VALUES(prog.id,next_home,'program_updated','Main home changed. The previous home''s contract fell through.',auth.uid(),_reason,
    jsonb_build_object('formerPropertyId',_property_id,'formerAddress',_address,'mainPropertyId',next_home,'deletionId',_deletion_id));
  IF NOT(prog.id=ANY(programs)) THEN programs:=programs||prog.id; END IF;
 END LOOP;
 -- 3. Shared history stays where it is, without the link to the deleted home. The remove action's own event is included.
 PERFORM set_config('resolve.breezeway_bridge_applying','on',true);
 FOREACH tab IN ARRAY keep_tabs LOOP
  EXECUTE format('UPDATE public.%I SET property_id=NULL WHERE property_id=$1',tab) USING _property_id;
  GET DIAGNOSTICS n=ROW_COUNT; kept:=kept||jsonb_build_object(tab,n);
 END LOOP;
 PERFORM set_config('resolve.breezeway_bridge_applying','',true);
 -- Leaving the program just added one label history row; copy it too.
 INSERT INTO property_deletion_records(deletion_id,former_property_id,former_address,source_table,outcome,record,recorded_by)
  SELECT _deletion_id,_property_id,_address,'property_label_events','removed',to_jsonb(l),auth.uid() FROM property_label_events l WHERE l.property_id=_property_id
  AND NOT EXISTS(SELECT 1 FROM property_deletion_records k WHERE k.deletion_id=_deletion_id AND k.source_table='property_label_events' AND k.record->>'id'=l.id::text);
 -- 4. This home's own enrollment, cards and setup rows leave. Their copies are above.
 FOREACH tab IN ARRAY drop_tabs||history_tabs LOOP
  EXECUTE format('DELETE FROM public.%I WHERE property_id=$1',tab) USING _property_id;
  GET DIAGNOSTICS n=ROW_COUNT; removed:=removed||jsonb_build_object(tab,n);
 END LOOP;
 PERFORM set_config('resolve.fell_through_release','',true);
 IF notices<>(SELECT count(*) FROM owner_notifications) OR welcomes<>(SELECT count(*) FROM owner_welcome_messages) THEN
  RAISE EXCEPTION 'A homeowner notice would have been created. Nothing was removed.'; END IF;
 RETURN jsonb_build_object('ownerrezId',(SELECT ownerrez_property_id FROM properties WHERE id=_property_id),'programs',to_jsonb(programs),'keptUnlinked',kept,'removed',removed,
  'copies',(SELECT count(*) FROM property_deletion_records WHERE deletion_id=_deletion_id));
EXCEPTION WHEN foreign_key_violation THEN RAISE EXCEPTION 'Linked records prevented deletion. Nothing was removed.';
END $function$;

CREATE OR REPLACE FUNCTION public.check_onboarding_property_delete(_property_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE p public.properties; reasons text[]:='{}'; n bigint; tab text; label text; scope jsonb; fk record; ids jsonb; fell boolean;
BEGIN
 IF NOT public.can_delete_onboarding_property() THEN RAISE EXCEPTION 'Only Admin and the Directors can delete an onboarding home.' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.properties WHERE id=_property_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'This home could not be found.'; END IF;
 IF p.lifecycle_status IS DISTINCT FROM 'onboarding' OR p.handoff_accepted_at IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.onboarding_projects j WHERE j.property_id=p.id AND (j.handoff_state IN ('ready','ready_for_ops','handoff_requested','accepted','ops_accepted') OR j.ops_accepted_at IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.property_handoffs h WHERE h.property_id=p.id AND h.status NOT IN ('draft','corrections')) THEN
  reasons:=array_append(reasons,'The home is no longer in Onboarding.');
 END IF;
 -- A home whose deal fell through (Status is Contract Fell Through) may leave with its OwnerRez ID, its empty budget and
 -- its unused Active Owner enrollment. Real bookings, amounts, hours, answers, tickets and files still stop it.
 fell:=private.property_fell_through(p.id);
 IF fell THEN
  IF EXISTS(SELECT 1 FROM public.arrival_reservations b WHERE b.property_id=p.id AND b.is_block IS NOT TRUE) THEN reasons:=array_append(reasons,'Guest or owner stays are on file.'); END IF;
  IF EXISTS(SELECT 1 FROM public.owner_program_properties e JOIN public.owner_programs op ON op.id=e.program_id WHERE e.property_id=p.id AND e.inclusion_status='included'
    AND NOT EXISTS(SELECT 1 FROM public.owner_program_properties o WHERE o.program_id=e.program_id AND o.property_id<>p.id AND o.inclusion_status='included' AND o.archived_at IS NULL)) THEN
   reasons:=array_append(reasons,'This is the only home in the homeowner''s Active Owner program.');
  ELSIF EXISTS(SELECT 1 FROM public.owner_programs op WHERE (op.property_id=p.id OR EXISTS(SELECT 1 FROM public.owner_program_properties e WHERE e.program_id=op.id AND e.property_id=p.id))
    AND (op.archived_at IS NOT NULL OR op.status IN('closed','completed','complete') OR NOT EXISTS(SELECT 1 FROM public.owner_program_properties o WHERE o.program_id=op.id AND o.property_id<>p.id AND o.inclusion_status='included' AND o.archived_at IS NULL))) THEN
   reasons:=array_append(reasons,'A finished Active Owner program must be kept.');
  END IF;
  IF EXISTS(SELECT 1 FROM public.ao_card_progress x JOIN public.ao_home_plan_cards k ON k.id=x.plan_card_id WHERE k.property_id=p.id)
   OR EXISTS(SELECT 1 FROM public.ao_home_plan_cards k WHERE k.property_id=p.id AND k.owner_completed_at IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.ao_contributions x JOIN public.ao_home_plan_cards k ON k.id=x.plan_card_id WHERE k.property_id=p.id)
   OR EXISTS(SELECT 1 FROM public.ao_contribution_changes x JOIN public.ao_home_plan_cards k ON k.id=x.plan_card_id WHERE k.property_id=p.id) THEN
   reasons:=array_append(reasons,'The homeowner has started work on this home.');
  END IF;
 ELSE
  IF nullif(btrim(p.ownerrez_property_id),'') IS NOT NULL THEN reasons:=array_append(reasons,'An OwnerRez ID is on file.'); END IF;
  IF p.lifecycle_status='onboarding' AND p.handoff_accepted_at IS NULL AND EXISTS(SELECT 1 FROM public.owner_program_properties e WHERE e.property_id=p.id) THEN
   reasons:=array_append(reasons,'This home is in Active Owner. If the deal fell through, set its Status to Contract Fell Through and check again.');
  END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.tickets WHERE property_id=p.id) THEN reasons:=array_append(reasons,'Operations tickets are on file.'); END IF;
 IF EXISTS(SELECT 1 FROM public.owner_time_entry_properties WHERE property_id=p.id)
 OR EXISTS(SELECT 1 FROM public.owner_time_entries e WHERE e.review_id IN (SELECT id FROM public.owner_reviews WHERE property_id=p.id OR onboarding_task_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id)))
 OR EXISTS(SELECT 1 FROM public.owner_time_entries e JOIN public.owner_programs op ON op.id=e.program_id WHERE (op.property_id=p.id OR EXISTS(SELECT 1 FROM public.owner_program_properties pp WHERE pp.program_id=op.id AND pp.property_id=p.id)) AND NOT EXISTS(SELECT 1 FROM public.owner_time_entry_properties ep WHERE ep.entry_id=e.id)) THEN
  reasons:=array_append(reasons,'Homeowner hours are on file.');
 END IF;
 IF EXISTS(SELECT 1 FROM public.owner_reviews r WHERE (r.property_id=p.id OR r.onboarding_task_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id) OR EXISTS(SELECT 1 FROM public.owner_review_properties rp WHERE rp.review_id=r.id AND rp.property_id=p.id)) AND (r.responded_at IS NOT NULL OR r.owner_decision IS NOT NULL OR r.owner_response IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.approvals a WHERE (a.property_id=p.id OR a.entity_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id)) AND (a.decided_at IS NOT NULL OR a.responded_at IS NOT NULL OR a.status IN ('approved','rejected','declined')))
 OR EXISTS(SELECT 1 FROM public.work_items w WHERE w.property_id=p.id AND (w.responded_at IS NOT NULL OR (to_jsonb(w)->'owner_response' IS NOT NULL AND to_jsonb(w)->'owner_response' NOT IN ('null'::jsonb,'[]'::jsonb,'{}'::jsonb,'""'::jsonb))))
 OR EXISTS(SELECT 1 FROM public.owner_request_messages m WHERE (m.property_id=p.id OR m.task_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id) OR m.review_id IN (SELECT id FROM public.owner_reviews WHERE property_id=p.id)) AND m.author_type='owner') THEN
  reasons:=array_append(reasons,'Homeowner decisions or answers are on file.');
 END IF;
 FOREACH tab IN ARRAY ARRAY['expenses','financial_requests','onboarding_budgets','onboarding_budget_lines','utility_costs','statement_reconciliations','claims','guest_recovery','expense_recoveries','property_financial_statements'] LOOP
  IF to_regclass('public.'||tab) IS NULL THEN CONTINUE; END IF;
  EXECUTE format('SELECT count(*) FROM public.%I t WHERE to_jsonb(t)->>''property_id''=$1::text OR to_jsonb(t)->>''project_id'' IN (SELECT id::text FROM public.onboarding_projects WHERE property_id=$1) OR to_jsonb(t)->>''task_id'' IN (SELECT id::text FROM public.onboarding_tasks WHERE property_id=$1) OR to_jsonb(t)->>''approval_id'' IN (SELECT id::text FROM public.approvals WHERE property_id=$1)',tab) INTO n USING p.id;
  IF fell AND tab='onboarding_budgets' AND private.fell_through_budget_empty(p.id) THEN n:=0; END IF;
  IF n>0 THEN reasons:=array_append(reasons,'Finance records are on file.'); EXIT; END IF;
 END LOOP;
 scope:=public.property_delete_scope(p.id);
 -- External file bytes cannot be deleted atomically with PostgreSQL rows. Never half-delete them.
 IF EXISTS(SELECT 1 FROM public.documents d WHERE d.ctid::text IN (SELECT jsonb_array_elements_text(scope->'documents')) AND (nullif(d.storage_path,'') IS NOT NULL OR nullif(d.external_url,'') IS NOT NULL)) THEN
  reasons:=array_append(reasons,'Stored files need a reviewed removal plan.');
 END IF;
 -- Protect records outside the permitted removal families, including shared-home rows and history.
 FOREACH tab IN ARRAY public.property_delete_tables() LOOP
  IF tab='properties' OR to_regclass('public.'||tab) IS NULL THEN CONTINUE; END IF;
  EXECUTE format('SELECT count(*) FROM public.%I t WHERE t.ctid::text IN (SELECT jsonb_array_elements_text($1)) AND to_jsonb(t)->>''property_id'' IS NOT NULL AND to_jsonb(t)->>''property_id''<>$2::text',tab) INTO n USING scope->tab,p.id;
  IF n>0 THEN reasons:=array_append(reasons,'Records shared with another home are on file.'); EXIT; END IF;
 END LOOP;
 FOR fk IN SELECT c.conrelid::regclass as child,c.confrelid::regclass as parent,ch.relname as childname,pa.relname as parentname,ca.attname as childcol,ra.attname as parentcol
 FROM pg_constraint c JOIN pg_class ch ON ch.oid=c.conrelid JOIN pg_class pa ON pa.oid=c.confrelid JOIN pg_namespace ns ON ns.oid=ch.relnamespace
 JOIN pg_attribute ca ON ca.attrelid=c.conrelid AND ca.attnum=c.conkey[1] JOIN pg_attribute ra ON ra.attrelid=c.confrelid AND ra.attnum=c.confkey[1]
 WHERE c.contype='f' AND ns.nspname='public' AND pa.relname=ANY(public.property_delete_tables()) AND NOT(ch.relname=ANY(public.property_delete_tables())) AND ch.relname<>'help_tickets'
  AND NOT(fell AND ch.relname=ANY(private.fell_through_tables())) LOOP
  EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON ch.%I=pa.%I WHERE pa.ctid::text IN (SELECT jsonb_array_elements_text($1))',fk.child,fk.parent,fk.childcol,fk.parentcol) INTO n USING scope->fk.parentname;
  IF n>0 THEN reasons:=array_append(reasons,'Other linked records must be kept.'); EXIT; END IF;
 END LOOP;
 -- Help tickets are retained and unlinked by the canonical delete action, never deleted with the home.
 FOR tab IN SELECT DISTINCT c.table_name FROM information_schema.columns c JOIN pg_class t ON t.relname=c.table_name JOIN pg_namespace ns ON ns.oid=t.relnamespace WHERE c.table_schema='public' AND c.column_name='property_id' AND ns.nspname='public' AND t.relkind='r' AND NOT(c.table_name=ANY(public.property_delete_tables())) AND c.table_name<>'help_tickets'
  AND NOT(fell AND c.table_name=ANY(private.fell_through_tables())) LOOP
  EXECUTE format('SELECT count(*) FROM public.%I WHERE property_id=$1',tab) INTO n USING p.id;
  IF n>0 AND NOT('Other linked records must be kept.'=ANY(reasons)) THEN reasons:=array_append(reasons,'Other linked records must be kept.'); END IF;
 END LOOP;
 label:=concat_ws(', ',nullif(btrim(p.address_line1),''),nullif(btrim(p.unit),''),nullif(btrim(p.city),''),nullif(concat_ws(' ',p.state,p.postal_code),''));
 IF nullif(btrim(p.address_line1),'') IS NULL THEN reasons:=array_append(reasons,'The home needs an address before deletion.'); END IF;
 RETURN jsonb_build_object('allowed',cardinality(reasons)=0,'address',label,'reasons',to_jsonb(reasons),'counts',(SELECT jsonb_object_agg(key,jsonb_array_length(value)) FROM jsonb_each(scope)));
END $function$
;

CREATE OR REPLACE FUNCTION public.delete_onboarding_property(_property_id uuid, _address text, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE checked jsonb; scope jsonb; tab text; ids jsonb; removed bigint; counts jsonb:='{}'; remaining jsonb; progressed boolean; actor text; audit_id uuid:=gen_random_uuid(); help_ids uuid[]; help_count integer; fell boolean; released jsonb:=NULL;
BEGIN
 IF NOT public.can_delete_onboarding_property() THEN RAISE EXCEPTION 'Only Admin and the Directors can delete an onboarding home.' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Write a reason for deleting this home.'; END IF;
 fell:=private.property_fell_through(_property_id);
 -- Freeze the predicate sources and descendants during this short, rare transaction.
 -- Sorted locks avoid different delete calls acquiring these relations in opposite orders.
 FOR tab IN SELECT relname FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relkind='r' AND (relname=ANY(public.property_delete_tables()) OR relname IN ('help_tickets','tickets','owner_time_entries','owner_time_entry_properties','owner_programs','owner_program_properties','expenses','financial_requests','onboarding_budgets','onboarding_budget_lines','utility_costs','statement_reconciliations','claims','guest_recovery','expense_recoveries','property_financial_statements') OR (fell AND relname=ANY(private.fell_through_tables()))) ORDER BY relname LOOP
  EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE',tab);
 END LOOP;
 PERFORM 1 FROM public.properties WHERE id=_property_id FOR UPDATE;
 checked:=public.check_onboarding_property_delete(_property_id);
 IF NOT (checked->>'allowed')::boolean THEN RAISE EXCEPTION '% Use Offboard instead.',(SELECT string_agg(value,' ') FROM jsonb_array_elements_text(checked->'reasons')); END IF;
 IF btrim(_address) IS DISTINCT FROM checked->>'address' THEN RAISE EXCEPTION 'Type the home address exactly to confirm.'; END IF;
 SELECT coalesce(full_name,'Admin or Director') INTO actor FROM public.profiles WHERE id=auth.uid();
 -- Preserve every Help ticket, its status and all prior history. Only its obsolete home link changes.
 SELECT coalesce(array_agg(id),'{}'::uuid[]),count(*) INTO help_ids,help_count FROM public.help_tickets WHERE property_id=_property_id;
 IF help_count>0 THEN
  UPDATE public.help_tickets SET property_id=NULL WHERE id=ANY(help_ids);
  INSERT INTO public.help_ticket_events(ticket_id,kind,author_id,author_name,body)
  SELECT id,'note',auth.uid(),coalesce(actor,'Admin or Director'),format('Linked home %s was removed. This Help ticket and all its history are retained.',checked->>'address')
  FROM public.help_tickets WHERE id=ANY(help_ids);
 END IF;
 -- The Status and its records are locked now, so the answer cannot change under this delete.
 IF fell IS DISTINCT FROM private.property_fell_through(_property_id) THEN RAISE EXCEPTION 'This home changed. Check it again before deleting.'; END IF;
 IF fell THEN released:=private.release_fell_through_home(_property_id,audit_id,checked->>'address',btrim(_reason)); END IF;
 scope:=public.property_delete_scope(_property_id); remaining:=scope;
 counts:=(SELECT jsonb_object_agg(key,jsonb_array_length(value)) FROM jsonb_each(scope));
 PERFORM set_config('resolve.property_delete_id',_property_id::text,true);
 -- FK failures are retried only after a child family was removed; the enclosing RPC is atomic.
 LOOP
  -- Row positions change when a trigger updates a row, so re-read the scope on every pass.
  progressed:=false; remaining:=public.property_delete_scope(_property_id);
  EXIT WHEN NOT EXISTS(SELECT 1 FROM jsonb_each(remaining) WHERE jsonb_array_length(value)>0);
  FOR tab,ids IN SELECT key,value FROM jsonb_each(remaining) WHERE jsonb_array_length(value)>0 ORDER BY CASE WHEN key='properties' THEN 1 ELSE 0 END,key LOOP
   BEGIN
    EXECUTE format('DELETE FROM public.%I WHERE ctid::text IN (SELECT jsonb_array_elements_text($1))',tab) USING ids;
    GET DIAGNOSTICS removed=ROW_COUNT;
    IF removed>0 THEN progressed:=true; END IF;
   EXCEPTION WHEN foreign_key_violation THEN NULL;
   END;
  END LOOP;
  IF NOT progressed THEN RAISE EXCEPTION 'Linked records prevented deletion. Nothing was removed. Use Offboard instead.'; END IF;
 END LOOP;
 PERFORM set_config('resolve.property_delete_id','',true);
 INSERT INTO public.audit_log(id,actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
 VALUES(audit_id,auth.uid(),coalesce(actor,'Admin or Director'),'property.deleted','property',_property_id,checked->>'address',btrim(_reason),jsonb_build_object('address',checked->>'address'),jsonb_build_object('removed',counts,'total',(SELECT sum(value::text::bigint) FROM jsonb_each(counts)),'helpTicketsPreserved',help_count)||CASE WHEN released IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('fellThrough',released) END);
 RETURN jsonb_build_object('auditId',audit_id,'removed',counts,'helpTicketsPreserved',help_count);
END $function$
;

REVOKE ALL ON FUNCTION private.property_fell_through(uuid),private.fell_through_budget_empty(uuid),private.fell_through_tables(),private.release_fell_through_home(uuid,uuid,text,text),private.block_property_deletion_record_change() FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO public.audit_log(actor_label,action,entity_type,entity_label,reason,after_value)
VALUES('Approved database change','property_delete_fell_through.applied','feature','Delete property for homes whose contract fell through','Approved: apply property-delete-fell-through',
 jsonb_build_object('homesDeleted',0,'rule','Status must be Contract Fell Through'));
