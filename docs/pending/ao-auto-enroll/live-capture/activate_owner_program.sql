CREATE OR REPLACE FUNCTION public.activate_owner_program(_program_id uuid, _expected_version uuid, _started_on date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE program public.owner_programs; enrollment public.owner_program_properties; home public.properties;
 confirmed_count integer:=0; first_close date; last_close date; closing_snapshot jsonb:='[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT (coalesce(public.has_role(auth.uid(),'admin'),false) OR coalesce(public.has_role(auth.uid(),'manager'),false) OR coalesce(public.is_onboarding_director(auth.uid()),false)) THEN
  RAISE EXCEPTION 'Only a supervisor or the Onboarding Director can enable owner participation.';
 END IF;
 SELECT * INTO program FROM public.owner_programs WHERE id=_program_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR _expected_version IS NULL OR program.report_version IS DISTINCT FROM _expected_version THEN
  RAISE EXCEPTION 'The program or its properties changed. Review current details first.';
 END IF;
 IF program.is_demo AND NOT (coalesce(public.has_role(auth.uid(),'admin'),false) OR coalesce(public.is_onboarding_director(auth.uid()),false)) THEN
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
