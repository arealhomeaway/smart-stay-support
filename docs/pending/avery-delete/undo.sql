-- Puts 13800 N. Avery Ln. back from its permanent copies, with the same IDs. Run only on a separate approval.
-- Record triggers are paused inside this one transaction so restoring old rows sends no notice, email or Breezeway action.
-- The deletion history and its copies stay. Nothing outside Resolve is touched.
DO $$
DECLARE target uuid:='65f2da3c-95ef-4573-9071-56169cee6b88'; del uuid; tab text; tables text[]:=ARRAY['properties','onboarding_projects','onboarding_project_stagers','onboarding_project_events','onboarding_budgets','property_external_links','property_field_provenance','property_label_assignments','property_label_events','owner_closing_updates','owner_closing_update_events','owner_program_properties','owner_reviews','owner_notifications','ao_daily_email_items','ao_home_plan_settings','ao_home_plan_settings_history','ao_home_plan_cards','ao_hours_report_homes','active_owner_setup_items','active_owner_enrollment_runs','pid_sync_review_items','property_pid_extra_fields'];
 linked text[]:=ARRAY['owner_program_events','owner_welcome_messages','breezeway_work_orders','breezeway_work_order_photos','breezeway_bridge_records','arrival_reservations','owner_programs']; paused text[]:='{}'; t record; cmd text; expected bigint; n bigint; notices bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM properties WHERE id=target) THEN RAISE EXCEPTION 'The home is already in Resolve.'; END IF;
 SELECT deletion_id INTO del FROM property_deletion_records WHERE former_property_id=target AND source_table='properties' ORDER BY recorded_at DESC LIMIT 1;
 IF del IS NULL THEN RAISE EXCEPTION 'No copies of this home were found.'; END IF;
 IF EXISTS(SELECT 1 FROM property_deletion_records WHERE deletion_id=del AND outcome='removed' AND NOT(source_table=ANY(tables))) THEN RAISE EXCEPTION 'Unexpected copied records. Review before restoring.'; END IF;
 IF EXISTS(SELECT 1 FROM properties WHERE ownerrez_property_id='505149') THEN RAISE EXCEPTION 'Another home now uses this OwnerRez ID.'; END IF;
 FOR t IN SELECT tg.tgrelid::regclass::text rel,tg.tgname FROM pg_trigger tg JOIN pg_class c ON c.oid=tg.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace
  WHERE ns.nspname='public' AND c.relname=ANY(tables||linked) AND NOT tg.tgisinternal AND tg.tgenabled='O' LOOP
  EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I',t.rel,t.tgname); paused:=paused||format('ALTER TABLE %s ENABLE TRIGGER %I',t.rel,t.tgname);
 END LOOP;
 FOREACH tab IN ARRAY tables LOOP
  -- Nightly listing-check rows may point to a run that has since been cleared; those rows are rebuilt by the next run.
  SELECT count(*) INTO expected FROM property_deletion_records k WHERE deletion_id=del AND source_table=tab AND outcome='removed'
   AND (tab<>'pid_sync_review_items' OR EXISTS(SELECT 1 FROM integration_events e WHERE e.id=(k.record->>'run_id')::uuid));
  EXECUTE format('INSERT INTO public.%I OVERRIDING SYSTEM VALUE SELECT (jsonb_populate_record(NULL::public.%I,k.record)).* FROM property_deletion_records k WHERE k.deletion_id=$1 AND k.source_table=%L AND k.outcome=''removed'' AND (%L<>''pid_sync_review_items'' OR EXISTS(SELECT 1 FROM integration_events e WHERE e.id=(k.record->>''run_id'')::uuid))',tab,tab,tab,tab) USING del;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>expected THEN RAISE EXCEPTION 'Restore count differs for %.',tab; END IF;
 END LOOP;
 FOREACH tab IN ARRAY linked LOOP
  EXECUTE format('UPDATE public.%I x SET property_id=$2 FROM property_deletion_records k WHERE k.deletion_id=$1 AND k.source_table=%L AND k.outcome=''kept_unlinked'' AND k.record->>%L=x.%I::text',tab,tab,CASE WHEN tab='arrival_reservations' THEN 'ownerrez_booking_id' ELSE 'id' END,CASE WHEN tab='arrival_reservations' THEN 'ownerrez_booking_id' ELSE 'id' END) USING del,target;
 END LOOP;
 FOREACH cmd IN ARRAY paused LOOP EXECUTE cmd; END LOOP;
 INSERT INTO audit_log(actor_label,action,entity_type,entity_id,entity_label,reason,after_value) VALUES('Approved database change','property.restored','property',target,'13800 N Avery Ln, Camby, Indiana 46113','Undo avery-delete',jsonb_build_object('deletionId',del));
END $$;
