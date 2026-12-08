-- Existing-appliance alternative: a genuine staff verification, never a pretend delivery.
CREATE FUNCTION public.ao_start_appliance_verification(_plan_card uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $function$
DECLARE uid uuid:=auth.uid(); pc public.ao_home_plan_cards; vid uuid;
BEGIN
  IF uid IS NULL OR NOT private.ao_is_editor(uid) THEN RAISE EXCEPTION 'Only an Active Owner editor can add this verification.' USING ERRCODE='42501'; END IF;
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=_plan_card FOR UPDATE;
  IF NOT FOUND OR pc.join_outcome<>'locked' OR pc.unlocked_at IS NOT NULL OR pc.linked_task_id IS NOT NULL
    OR NOT EXISTS(SELECT 1 FROM public.ao_library_cards c WHERE c.id=pc.card_id AND c.code='N02') THEN
    RAISE EXCEPTION 'This card needs its linked staff step or an existing verification.';
  END IF;
  INSERT INTO public.ao_appliance_verifications(plan_card_id,property_id,created_by)
  VALUES(pc.id,pc.property_id,uid) RETURNING id INTO vid;
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
  VALUES(uid,'Active Owner editor','ao_appliance_verification_started','ao_appliance_verification',vid,'Existing appliances',jsonb_build_object('planCardId',pc.id,'propertyId',pc.property_id));
  RETURN vid;
END $function$;
REVOKE ALL ON FUNCTION public.ao_start_appliance_verification(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ao_start_appliance_verification(uuid) TO authenticated,service_role;

CREATE FUNCTION public.ao_complete_appliance_verification(_verification uuid,_notes text,_files jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $function$
DECLARE uid uuid:=auth.uid(); v public.ao_appliance_verifications; pc public.ao_home_plan_cards; f jsonb; clean_files jsonb;
BEGIN
  IF uid IS NULL OR NOT private.ao_is_editor(uid) THEN RAISE EXCEPTION 'Only an Active Owner editor can verify existing appliances.' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_notes,'')))<3 THEN RAISE EXCEPTION 'Record what you verified.'; END IF;
  IF length(_notes)>2000 THEN RAISE EXCEPTION 'Keep the verification note under 2,000 characters.'; END IF;
  IF jsonb_typeof(_files) IS DISTINCT FROM 'array' OR jsonb_array_length(_files)<1 OR jsonb_array_length(_files)>20 THEN
    RAISE EXCEPTION 'Add at least one owner-shared appliance record or label photo.';
  END IF;
  SELECT * INTO v FROM public.ao_appliance_verifications WHERE id=_verification FOR UPDATE;
  IF NOT FOUND OR v.status<>'pending' THEN RAISE EXCEPTION 'This verification was already completed. Refresh to see it.'; END IF;
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=v.plan_card_id;
  IF NOT FOUND OR pc.property_id IS DISTINCT FROM v.property_id OR pc.owner_completed_at IS NOT NULL THEN RAISE EXCEPTION 'The homeowner card changed. Stop and inspect it.'; END IF;
  FOR f IN SELECT * FROM jsonb_array_elements(_files) LOOP
    IF NOT EXISTS(SELECT 1 FROM public.documents d JOIN public.owner_programs p ON p.id=pc.program_id
      WHERE d.id=(f->>'document_id')::uuid AND d.property_id=v.property_id AND d.entity_type='property' AND d.entity_id=v.property_id
        AND d.upload_status='stored' AND d.visibility='owner_shared' AND d.deleted_at IS NULL AND d.archived_at IS NULL
        AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id AND d.is_demo=p.is_demo) THEN
      RAISE EXCEPTION 'Every file must be stored and shared with this home''s homeowner.';
    END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(jsonb_build_object('document_id',x->>'document_id','name',left(coalesce(x->>'name',''),300))),'[]'::jsonb)
  INTO clean_files FROM jsonb_array_elements(_files) x;
  UPDATE public.ao_appliance_verifications SET status='completed',notes=btrim(_notes),files=clean_files,completed_by=uid,completed_at=now() WHERE id=v.id;
  PERFORM private.ao_unlock(pc.id,uid);
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,before_value,after_value)
  VALUES(uid,'Active Owner editor','ao_existing_appliances_verified','ao_appliance_verification',v.id,'Existing appliances',
    jsonb_build_object('status','pending'),jsonb_build_object('status','completed','planCardId',pc.id,'fileCount',jsonb_array_length(clean_files)));
  RETURN v.id;
END $function$;
REVOKE ALL ON FUNCTION public.ao_complete_appliance_verification(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ao_complete_appliance_verification(uuid,text,jsonb) TO authenticated,service_role;

INSERT INTO public.ao_appliance_verifications(id,plan_card_id,property_id,created_by) VALUES
  ('b1000000-0000-4000-8000-000000000001','ab29149c-092b-4f19-b199-8569c0fbaeb8','bacd3693-5a52-4ec0-a560-1281aadac37e',NULL),
  ('b1000000-0000-4000-8000-000000000002','68b098cb-0788-4502-9c60-b4aeec533343','79319968-80c9-4f00-b6c9-608c0b1881dc',NULL),
  ('b1000000-0000-4000-8000-000000000003','4cf20c5f-4058-4ec0-bb03-191d340a4c5f','9de75678-9e34-4219-a186-ed0da15f0092',NULL);
