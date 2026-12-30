-- Apply only after the exact words: Approved: apply avery-delete   (after property-delete-fell-through is applied)
-- One transaction through the checked Delete property action. Any surprise puts everything back.
DO $$
DECLARE target uuid:='65f2da3c-95ef-4573-9071-56169cee6b88'; runk uuid:='f33946eb-ccdb-4466-b045-59994f48c1d6'; keep uuid[]:=ARRAY['c74ff185-daaa-4551-9268-2a51a56e81ae','c469d274-9871-40a7-a579-529cbe8d20ac']::uuid[];
 actor uuid:='98bd6696-4018-4965-b645-0471c5ae3925'; before_homes jsonb; before_links jsonb; before_program jsonb; before_events bigint; before_mail bigint; before_welcome bigint; before_notices bigint; own_notices bigint; result jsonb;
BEGIN
 IF NOT public.has_role(actor,'admin') THEN RAISE EXCEPTION 'The approving Admin account changed. Nothing removed.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM properties WHERE id=target AND address_line1='13800 N Avery Ln' AND lifecycle_status='onboarding' AND ownerrez_property_id='505149') THEN RAISE EXCEPTION 'The approved home changed. Nothing removed.'; END IF;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) INTO before_homes FROM properties p WHERE p.id=ANY(keep);
 SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) INTO before_links FROM owner_program_properties e WHERE e.program_id=runk AND e.property_id=ANY(keep) AND e.inclusion_status='included';
 IF jsonb_array_length(coalesce(before_homes,'[]'))<>2 OR jsonb_array_length(coalesce(before_links,'[]'))<>2 THEN RAISE EXCEPTION 'The other two homes changed. Nothing removed.'; END IF;
 SELECT to_jsonb(o)-ARRAY['property_id','updated_at','report_version'] INTO before_program FROM owner_programs o WHERE o.id=runk;
 SELECT count(*) INTO before_events FROM owner_program_events WHERE program_id=runk;
 SELECT count(*) INTO before_mail FROM email_log; SELECT count(*) INTO before_welcome FROM owner_welcome_messages; SELECT count(*) INTO before_notices FROM owner_notifications;
 SELECT count(*) INTO own_notices FROM owner_notifications n JOIN owner_reviews r ON r.id=n.review_id WHERE r.property_id=target;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor::text,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 result:=public.delete_onboarding_property(target,'13800 N Avery Ln, Camby, Indiana 46113','The purchase contract fell through. Approved by the Admin.');
 IF EXISTS(SELECT 1 FROM properties WHERE id=target) OR EXISTS(SELECT 1 FROM ao_home_plan_cards WHERE property_id=target) OR EXISTS(SELECT 1 FROM owner_reviews WHERE property_id=target) THEN RAISE EXCEPTION 'The home was not fully removed; rolled back.'; END IF;
 IF before_homes IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM properties p WHERE p.id=ANY(keep))
 OR before_links IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM owner_program_properties e WHERE e.program_id=runk) THEN RAISE EXCEPTION 'Another Runk home changed; rolled back.'; END IF;
 IF before_program IS DISTINCT FROM (SELECT to_jsonb(o)-ARRAY['property_id','updated_at','report_version'] FROM owner_programs o WHERE o.id=runk) THEN RAISE EXCEPTION 'The Runk program changed; rolled back.'; END IF;
 IF (SELECT count(*) FROM owner_program_events WHERE program_id=runk)<before_events+2 THEN RAISE EXCEPTION 'Program history is incomplete; rolled back.'; END IF;
 IF before_mail<>(SELECT count(*) FROM email_log) OR before_welcome<>(SELECT count(*) FROM owner_welcome_messages) OR before_notices-own_notices<>(SELECT count(*) FROM owner_notifications) THEN RAISE EXCEPTION 'A notice or email was created; rolled back.'; END IF;
END $$;
