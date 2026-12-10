CREATE OR REPLACE FUNCTION private.owner_lifecycle_program(_program_id uuid, _expected_version uuid, _supervisor boolean DEFAULT true)
 RETURNS owner_programs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE program public.owner_programs; actor uuid:=private.owner_lifecycle_staff(_supervisor); BEGIN
 SELECT * INTO program FROM public.owner_programs WHERE id=_program_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR _expected_version IS NULL OR program.report_version IS DISTINCT FROM _expected_version THEN
  RAISE EXCEPTION 'The program changed. Review the current details before saving; your draft can be kept.';
 END IF;
 IF program.archived_at IS NOT NULL OR program.status IN('closed','completed','complete') THEN RAISE EXCEPTION 'This program is no longer open for changes.'; END IF;
 IF program.is_demo AND NOT (coalesce(public.has_role(actor,'admin'),false) OR coalesce(public.is_onboarding_director(actor),false)) THEN RAISE EXCEPTION 'Only an administrator or the Onboarding Director can change a demo owner program.'; END IF;
 PERFORM 1 FROM public.property_owners WHERE id=program.owner_record_id AND active FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'This program requires an active canonical Owner.'; END IF;
 RETURN program;
END $function$;
