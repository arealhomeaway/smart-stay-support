-- Staged data change: start opportunity plans for 7408 N 159th East Ave and 6619 S. Aster Ave.
-- Apply only after: Approved: apply runk-start-opportunity-plans
-- Does NOT send a "plan is ready" email or any owner notice.

DO $$
DECLARE
  v_actor uuid := '98bd6696-4018-4965-b645-0471c5ae3925'::uuid;
  v_program uuid := 'f33946eb-ccdb-4466-b045-59994f48c1d6'::uuid;
  v_home_159 uuid := 'c74ff185-daaa-4551-9268-2a51a56e81ae'::uuid;
  v_home_aster uuid := 'c469d274-9871-40a7-a579-529cbe8d20ac'::uuid;
  v_notifs_before int;
  v_notifs_after int;
  v_res_159 jsonb;
  v_res_aster jsonb;
  v_cards_159 int;
  v_cards_aster int;
BEGIN
  IF md5(pg_get_functiondef('private.ao_start_home_plan(uuid,uuid,uuid[])'::regprocedure)) IS DISTINCT FROM 'bf5aac2691744274a21054d1e3f8d603'
     OR md5(pg_get_functiondef('private.ao_plan_outcomes(uuid,uuid[])'::regprocedure)) IS DISTINCT FROM '8ef4e02e482b160c032abf7077aacba5'
     OR md5(pg_get_functiondef('private.ao_add_plan_card(uuid,uuid,uuid,text,uuid,jsonb,uuid)'::regprocedure)) IS DISTINCT FROM 'ec4a414df2be88ff0f3a21e408234e9a'
     OR md5(pg_get_functiondef('private.ao_home_program(uuid)'::regprocedure)) IS DISTINCT FROM 'abf2f775abbe224bf97cb13f21a5fc36'
     OR md5(pg_get_functiondef('private.ao_home_stage(uuid)'::regprocedure)) IS DISTINCT FROM '5de9a1721690100b432657247fcee88d'
     OR md5(pg_get_functiondef('public.notify_owner_of_review()'::regprocedure)) IS DISTINCT FROM '6df7443f26c1a836f752b0997205753c' THEN
    RAISE EXCEPTION 'Preflight failed: an Active Owner plan-start or notice function changed since staging.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.owner_programs
    WHERE id = v_program AND status = 'active' AND started_on = DATE '2027-01-08'
      AND archived_at IS NULL AND is_demo = false
  ) THEN
    RAISE EXCEPTION 'Preflight failed: the Runk program is no longer in the expected active state starting 2027-01-08.';
  END IF;

  IF (SELECT count(*)::int FROM public.owner_program_properties opp
      JOIN public.ao_home_plan_settings s ON s.property_id = opp.property_id
      WHERE opp.program_id = v_program
        AND opp.property_id IN (v_home_159, v_home_aster)
        AND opp.inclusion_status = 'included' AND opp.archived_at IS NULL
        AND s.automated = false) <> 2 THEN
    RAISE EXCEPTION 'Preflight failed: both Runk homes must be included with automated = false before starting their plans.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.ao_home_plan_cards WHERE property_id IN (v_home_159, v_home_aster))
     OR EXISTS (SELECT 1 FROM public.owner_reviews WHERE property_id IN (v_home_159, v_home_aster)) THEN
    RAISE EXCEPTION 'Preflight failed: one or both Runk homes already have Active Owner plan cards or reviews.';
  END IF;

  SELECT count(*)::int INTO v_notifs_before FROM public.owner_notifications WHERE program_id = v_program;

  v_res_159 := private.ao_start_home_plan(v_home_159, v_actor, ARRAY[]::uuid[]);
  v_res_aster := private.ao_start_home_plan(v_home_aster, v_actor, ARRAY[]::uuid[]);

  SELECT count(*)::int INTO v_cards_159 FROM public.ao_home_plan_cards WHERE property_id = v_home_159;
  SELECT count(*)::int INTO v_cards_aster FROM public.ao_home_plan_cards WHERE property_id = v_home_aster;
  IF v_cards_159 <= 0 OR v_cards_aster <= 0 THEN
    RAISE EXCEPTION 'Aborting: expected plan cards on both Runk homes (159th=%, Aster=%).', v_cards_159, v_cards_aster;
  END IF;

  SELECT count(*)::int INTO v_notifs_after FROM public.owner_notifications WHERE program_id = v_program;
  IF v_notifs_after <> v_notifs_before THEN
    RAISE EXCEPTION 'Aborting: an owner notice was created while starting the Runk plans (% -> %).', v_notifs_before, v_notifs_after;
  END IF;

  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
  VALUES (
    v_actor,
    'ao.runk_plans_started',
    'owner_program',
    v_program,
    'Runk 159th OK LLC',
    'Started opportunity plans for 7408 N 159th East Ave and 6619 S. Aster Ave. without sending a plan-is-ready email.',
    jsonb_build_object(
      'home159Automated', false, 'home159Cards', 0,
      'homeAsterAutomated', false, 'homeAsterCards', 0,
      'programStartedOn', '2027-01-08'
    ),
    jsonb_build_object(
      'home159Automated', true, 'home159Cards', v_cards_159, 'home159Result', v_res_159,
      'homeAsterAutomated', true, 'homeAsterCards', v_cards_aster, 'homeAsterResult', v_res_aster,
      'noticesCreated', 0, 'planReadyEmailSent', false
    )
  );
END $$;