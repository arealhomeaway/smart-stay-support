-- Guarded undo for docs/pending/fern-unlock-two-cards
-- Refuses to revert if the homeowner has already responded or logged hours on either card.

DO $$
DECLARE
  v_actor uuid := '98bd6696-4018-4965-b645-0471c5ae3925'::uuid;
  v_property uuid := 'e0fc2763-1186-4b5a-9866-2bd9ff86f55d'::uuid;
  v_program uuid := 'c4f09fc4-7c10-4f35-964d-ed183d7691d7'::uuid;
  v_a26 uuid := '37beb83c-2042-4fdd-9496-a3bf7acdf36f'::uuid;
  v_a39 uuid := '05b04cca-e60d-4260-a2d0-713ccbc3be56'::uuid;
  v_r26 uuid := 'a06a2d29-172b-4fe2-a311-1b7f7db4aeb8'::uuid;
  v_r39 uuid := '0d2f3573-7c6a-40b9-b390-c78d66600546'::uuid;
  v_prev_engine text := current_setting('resolve.ao_engine_item_update', true);
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.owner_reviews r
    WHERE r.id IN (v_r26, v_r39)
      AND (r.responded_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.owner_time_entries t WHERE t.review_id = r.id))
  ) OR EXISTS (
    SELECT 1 FROM public.ao_home_plan_cards pc
    WHERE pc.id IN (v_a26, v_a39) AND pc.owner_completed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot undo: homeowner has already responded or logged time on A26 or A39.';
  END IF;

  UPDATE public.ao_home_plan_cards
  SET unlocked_at = NULL,
      unlocked_by = NULL,
      deadline_at = NULL,
      reminder_at = NULL,
      cutoff_at = NULL,
      reminder_sent_at = NULL
  WHERE id IN (v_a26, v_a39)
    AND property_id = v_property
    AND program_id = v_program;

  PERFORM set_config('resolve.ao_engine_item_update', 'on', true);
  UPDATE public.owner_reviews
  SET status = 'prepared',
      available_from = NULL,
      respond_by = NULL,
      recommendation = 'Coming soon: waiting on ARHA to Locked until ARHA uploads the floor plan',
      updated_at = '2026-11-25 18:12:22.437368+00'::timestamptz
  WHERE id = v_r26;

  UPDATE public.owner_reviews
  SET status = 'prepared',
      available_from = NULL,
      respond_by = NULL,
      recommendation = 'Coming soon: waiting on ARHA to Locked until ARHA sends the agreement',
      updated_at = '2026-11-25 18:12:22.437368+00'::timestamptz
  WHERE id = v_r39;
  PERFORM set_config('resolve.ao_engine_item_update', coalesce(v_prev_engine, ''), true);

  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, reason, after_value)
  VALUES (
    v_actor,
    'ao.manual_card_unlock_reverted',
    'property',
    v_property,
    '3400 N Fern Avenue',
    'Reverted manual unlock of A26 and A39 for 3400 N Fern Avenue.',
    jsonb_build_object('programId', v_program, 'planCardIds', jsonb_build_array(v_a26, v_a39))
  );
END $$;