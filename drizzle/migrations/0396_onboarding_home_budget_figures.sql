-- onboarding-home preflight: the budget columns must not exist yet; the save function must exist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='onboarding_projects'
             AND column_name IN ('dfy_furnishing_estimate','dfy_make_ready_estimate','budget_link','estimated_margin',
               'total_furnishing','total_repair_estimate','houzz_estimate_link','furnishing_change',
               'first_invoice_amount','second_invoice_amount','third_invoice_amount','final_repair_cost')) THEN
    RAISE EXCEPTION 'preflight: a budget column already exists';
  END IF;
  IF to_regprocedure('public.save_onboarding_project_details(uuid, jsonb)') IS NULL THEN
    RAISE EXCEPTION 'preflight: save_onboarding_project_details is missing';
  END IF;
END $$;
-- onboarding-home: Budget & Invoices figures on the onboarding project (Help Tickets #53, #64).
-- Additive: twelve nullable columns. Saves go through the existing caller-authenticated save,
-- under the existing update rule, with one history line per changed field.
ALTER TABLE public.onboarding_projects
  ADD COLUMN dfy_furnishing_estimate numeric(12,2),
  ADD COLUMN dfy_make_ready_estimate numeric(12,2),
  ADD COLUMN budget_link text,
  ADD COLUMN estimated_margin numeric(12,2),
  ADD COLUMN total_furnishing numeric(12,2),
  ADD COLUMN total_repair_estimate numeric(12,2),
  ADD COLUMN houzz_estimate_link text,
  ADD COLUMN furnishing_change numeric(12,2),
  ADD COLUMN first_invoice_amount numeric(12,2),
  ADD COLUMN second_invoice_amount numeric(12,2),
  ADD COLUMN third_invoice_amount numeric(12,2),
  ADD COLUMN final_repair_cost numeric(12,2);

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
  _money text[] := ARRAY['dfy_furnishing_estimate','dfy_make_ready_estimate','estimated_margin','total_furnishing',
    'total_repair_estimate','furnishing_change','first_invoice_amount','second_invoice_amount','third_invoice_amount','final_repair_cost'];
  _links text[] := ARRAY['budget_link','houzz_estimate_link'];
  _fields text[] := ARRAY['owner_type', 'project_status', 'pma_status', 'invoice_status',
    'greater_area', 'weekly_status', 'committed_handoff_on'] || _money || _links;
  _labels jsonb := jsonb_build_object(
    'owner_type', 'Owner Type', 'project_status', 'Status', 'pma_status', 'PMA Status',
    'invoice_status', 'Invoice Status', 'greater_area', 'Greater Area', 'weekly_status', 'Weekly status',
    'committed_handoff_on', 'Committed Handoff Date',
    'dfy_furnishing_estimate', 'DFY furnishing estimate', 'dfy_make_ready_estimate', 'DFY make ready estimate',
    'budget_link', 'Onboarding budget link', 'estimated_margin', 'Estimated margin',
    'total_furnishing', 'Total furnishing', 'total_repair_estimate', 'Total repair estimate',
    'houzz_estimate_link', 'Signed Houzz estimate link', 'furnishing_change', 'Change on furnishing',
    'first_invoice_amount', 'First invoice amount', 'second_invoice_amount', 'Second invoice amount',
    'third_invoice_amount', 'Third invoice amount', 'final_repair_cost', 'Final repair cost');
  _changed integer := 0;
  _num numeric;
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
    IF _key = ANY(_money) AND nullif(btrim(_patch->>_key), '') IS NOT NULL THEN
      BEGIN
        _num := (_patch->>_key)::numeric;
      EXCEPTION WHEN others THEN
        RAISE EXCEPTION '% must be an amount.', _labels->>_key;
      END;
      IF abs(_num) >= 10000000000 THEN
        RAISE EXCEPTION '% is too large.', _labels->>_key;
      END IF;
    END IF;
    IF _key = ANY(_links) AND nullif(btrim(_patch->>_key), '') IS NOT NULL
       AND (btrim(_patch->>_key) !~* '^https?://' OR length(_patch->>_key) > 2000) THEN
      RAISE EXCEPTION '% must be a web link.', _labels->>_key;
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
      THEN nullif(_patch->>'committed_handoff_on', '')::date ELSE committed_handoff_on END,
    dfy_furnishing_estimate = CASE WHEN _patch ? 'dfy_furnishing_estimate' THEN nullif(btrim(_patch->>'dfy_furnishing_estimate'), '')::numeric ELSE dfy_furnishing_estimate END,
    dfy_make_ready_estimate = CASE WHEN _patch ? 'dfy_make_ready_estimate' THEN nullif(btrim(_patch->>'dfy_make_ready_estimate'), '')::numeric ELSE dfy_make_ready_estimate END,
    budget_link = CASE WHEN _patch ? 'budget_link' THEN nullif(btrim(_patch->>'budget_link'), '') ELSE budget_link END,
    estimated_margin = CASE WHEN _patch ? 'estimated_margin' THEN nullif(btrim(_patch->>'estimated_margin'), '')::numeric ELSE estimated_margin END,
    total_furnishing = CASE WHEN _patch ? 'total_furnishing' THEN nullif(btrim(_patch->>'total_furnishing'), '')::numeric ELSE total_furnishing END,
    total_repair_estimate = CASE WHEN _patch ? 'total_repair_estimate' THEN nullif(btrim(_patch->>'total_repair_estimate'), '')::numeric ELSE total_repair_estimate END,
    houzz_estimate_link = CASE WHEN _patch ? 'houzz_estimate_link' THEN nullif(btrim(_patch->>'houzz_estimate_link'), '') ELSE houzz_estimate_link END,
    furnishing_change = CASE WHEN _patch ? 'furnishing_change' THEN nullif(btrim(_patch->>'furnishing_change'), '')::numeric ELSE furnishing_change END,
    first_invoice_amount = CASE WHEN _patch ? 'first_invoice_amount' THEN nullif(btrim(_patch->>'first_invoice_amount'), '')::numeric ELSE first_invoice_amount END,
    second_invoice_amount = CASE WHEN _patch ? 'second_invoice_amount' THEN nullif(btrim(_patch->>'second_invoice_amount'), '')::numeric ELSE second_invoice_amount END,
    third_invoice_amount = CASE WHEN _patch ? 'third_invoice_amount' THEN nullif(btrim(_patch->>'third_invoice_amount'), '')::numeric ELSE third_invoice_amount END,
    final_repair_cost = CASE WHEN _patch ? 'final_repair_cost' THEN nullif(btrim(_patch->>'final_repair_cost'), '')::numeric ELSE final_repair_cost END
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