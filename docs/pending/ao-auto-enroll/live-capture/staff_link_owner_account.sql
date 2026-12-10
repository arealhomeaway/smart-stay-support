CREATE OR REPLACE FUNCTION public.staff_link_owner_account(_program_id uuid, _user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE account auth.users; program public.owner_programs; included uuid[];
BEGIN
 IF coalesce(private.is_synthetic_account(),false) THEN RAISE EXCEPTION 'Test accounts cannot link homeowner accounts to real programs.'; END IF;
 IF auth.uid() IS NULL OR NOT (coalesce(public.has_role(auth.uid(),'admin'),false) OR coalesce(public.has_role(auth.uid(),'manager'),false) OR coalesce(public.is_onboarding_director(auth.uid()),false)) THEN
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
