-- onboarding-home undo: restore the earlier save (seven fields). Columns and saved figures stay on record, marked retired.
CREATE OR REPLACE FUNCTION public.save_onboarding_project_details(_project_id uuid, _patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _old public.onboarding_projects;
  _new public.onboarding_projects;
  _key text;
  _fields text[] := ARRAY['owner_type', 'project_status', 'pma_status', 'invoice_status',
    'greater_area', 'weekly_status', 'committed_handoff_on'];
  _labels jsonb := jsonb_build_object(
    'owner_type', 'Owner Type', 'project_status', 'Status', 'pma_status', 'PMA Status',
    'invoice_status', 'Invoice Status', 'greater_area', 'Greater Area', 'weekly_status', 'Weekly status',
    'committed_handoff_on', 'Committed Handoff Date');
  _changed integer := 0;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to save.' USING ERRCODE = '42501';
  END IF;
  IF _patch IS NULL OR jsonb_typeof(_patch) <> 'object' THEN
    RAISE EXCEPTION 'Nothing to save.';
  END IF;
  FOR _key IN SELECT jsonb_object_keys(_patch) LOOP
    IF NOT _key = ANY(_fields) THEN
      RAISE EXCEPTION 'This field cannot be saved here: %', _key;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.onboarding_projects WHERE id = _project_id) THEN
    RAISE EXCEPTION 'This home could not be found.';
  END IF;
  SELECT * INTO _old FROM public.onboarding_projects WHERE id = _project_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can view this home but not change it.' USING ERRCODE = '42501';
  END IF;
  IF _patch ? 'project_status'
     AND nullif(btrim(_patch->>'project_status'), '') IS DISTINCT FROM _old.project_status
     AND NOT (_old.project_manager = _uid OR public.is_onboarding_director(_uid) OR public.has_role(_uid, 'admin')) THEN
    RAISE EXCEPTION 'Status is set by the Project Manager.' USING ERRCODE = '42501';
  END IF;
  IF _patch ? 'committed_handoff_on' AND _old.committed_handoff_on IS NOT NULL
     AND nullif(_patch->>'committed_handoff_on', '')::date IS DISTINCT FROM _old.committed_handoff_on THEN
    RAISE EXCEPTION 'The Committed Handoff Date is locked. A Supervisor or Admin can correct it with a reason.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.onboarding_projects SET
    owner_type = CASE WHEN _patch ? 'owner_type' THEN nullif(btrim(_patch->>'owner_type'), '') ELSE owner_type END,
    project_status = CASE WHEN _patch ? 'project_status' THEN nullif(btrim(_patch->>'project_status'), '') ELSE project_status END,
    pma_status = CASE WHEN _patch ? 'pma_status' THEN nullif(btrim(_patch->>'pma_status'), '') ELSE pma_status END,
    invoice_status = CASE WHEN _patch ? 'invoice_status' THEN nullif(btrim(_patch->>'invoice_status'), '') ELSE invoice_status END,
    greater_area = CASE WHEN _patch ? 'greater_area' THEN nullif(btrim(_patch->>'greater_area'), '') ELSE greater_area END,
    weekly_status = CASE WHEN _patch ? 'weekly_status' THEN nullif(btrim(_patch->>'weekly_status'), '') ELSE weekly_status END,
    committed_handoff_on = CASE WHEN _patch ? 'committed_handoff_on'
      THEN nullif(_patch->>'committed_handoff_on', '')::date ELSE committed_handoff_on END
  WHERE id = _project_id
  RETURNING * INTO _new;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can view this home but not change it.' USING ERRCODE = '42501';
  END IF;

  FOREACH _key IN ARRAY _fields LOOP
    IF (to_jsonb(_old)->>_key) IS DISTINCT FROM (to_jsonb(_new)->>_key) THEN
      INSERT INTO public.onboarding_project_events
        (project_id, property_id, kind, summary, detail, prior_value, new_value, actor, is_demo)
      VALUES (_new.id, _new.property_id, 'project_detail_changed',
        (_labels->>_key) || ' changed', NULL, to_jsonb(_old)->>_key, to_jsonb(_new)->>_key, _uid, _new.is_demo);
      _changed := _changed + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('projectId', _new.id, 'changed', _changed);
END;
$function$;
DO $$
DECLARE c text;
BEGIN
  FOREACH c IN ARRAY ARRAY['dfy_furnishing_estimate','dfy_make_ready_estimate','budget_link','estimated_margin',
    'total_furnishing','total_repair_estimate','houzz_estimate_link','furnishing_change',
    'first_invoice_amount','second_invoice_amount','third_invoice_amount','final_repair_cost'] LOOP
    EXECUTE format('COMMENT ON COLUMN public.onboarding_projects.%I IS %L', c, 'DEPRECATED: onboarding-home undo, saved values kept');
  END LOOP;
END $$;
