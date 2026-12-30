-- Guarded undo for docs/pending/runk-start-opportunity-plans
-- Turns automated back off and removes unstarted cards/reviews only if no homeowner activity exists.
-- Settings history and audit history are retained.

DO $$
DECLARE
  v_actor uuid := '98bd6696-4018-4965-b645-0471c5ae3925'::uuid;
  v_program uuid := 'f33946eb-ccdb-4466-b045-59994f48c1d6'::uuid;
  v_home_159 uuid := 'c74ff185-daaa-4551-9268-2a51a56e81ae'::uuid;
  v_home_aster uuid := 'c469d274-9871-40a7-a579-529cbe8d20ac'::uuid;
  v_removed_cards int;
  v_removed_reviews int;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.owner_reviews
    WHERE property_id IN (v_home_159, v_home_aster)
      AND (responded_at IS NOT NULL OR owner_decision IS NOT NULL OR owner_response IS NOT NULL)
  ) OR EXISTS (
    SELECT 1 FROM public.owner_time_entries t
    JOIN public.owner_reviews r ON r.id = t.review_id
    WHERE r.property_id IN (v_home_159, v_home_aster)
  ) OR EXISTS (
    SELECT 1 FROM public.ao_contributions c
    JOIN public.ao_home_plan_cards pc ON pc.id = c.plan_card_id
    WHERE pc.property_id IN (v_home_159, v_home_aster)
  ) OR EXISTS (
    SELECT 1 FROM public.owner_work_saves s
    JOIN public.ao_home_plan_cards pc ON pc.id = s.card_id
    WHERE pc.property_id IN (v_home_159, v_home_aster)
  ) OR EXISTS (
    SELECT 1 FROM public.owner_request_messages m
    JOIN public.owner_reviews r ON r.id = m.review_id
    WHERE r.property_id IN (v_home_159, v_home_aster)
  ) THEN
    RAISE EXCEPTION 'Cannot undo: one of the two Runk homes now has homeowner activity or conversation messages.';
  END IF;

  UPDATE public.ao_home_plan_settings
  SET automated = false, updated_by = v_actor, updated_at = now()
  WHERE property_id IN (v_home_159, v_home_aster);

  INSERT INTO public.ao_home_plan_settings_history(property_id, automated, changed_by)
  VALUES (v_home_159, false, v_actor), (v_home_aster, false, v_actor);

  DELETE FROM public.ao_home_plan_cards WHERE property_id IN (v_home_159, v_home_aster);
  GET DIAGNOSTICS v_removed_cards = ROW_COUNT;

  DELETE FROM public.owner_reviews WHERE property_id IN (v_home_159, v_home_aster);
  GET DIAGNOSTICS v_removed_reviews = ROW_COUNT;

  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, reason, after_value)
  VALUES (
    v_actor,
    'ao.runk_plans_start_undone',
    'owner_program',
    v_program,
    'Runk 159th OK LLC',
    'Reverted opportunity plan start for 7408 N 159th East Ave and 6619 S. Aster Ave. before any homeowner activity.',
    jsonb_build_object('removedCards', v_removed_cards, 'removedReviews', v_removed_reviews, 'automated', false)
  );
END $$;