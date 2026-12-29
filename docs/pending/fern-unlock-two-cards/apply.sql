-- Staged data change: unlock A26 (Review the floor plan) and A39 (Review and sign the homeowner service agreement)
-- for 3400 N Fern Avenue (property e0fc2763-1186-4b5a-9866-2bd9ff86f55d, program c4f09fc4-7c10-4f35-964d-ed183d7691d7).
-- Zero owner notices or emails. No onboarding tasks or other cards modified.

DO $$
DECLARE
  v_actor uuid := '98bd6696-4018-4965-b645-0471c5ae3925'::uuid;
  v_property uuid := 'e0fc2763-1186-4b5a-9866-2bd9ff86f55d'::uuid;
  v_program uuid := 'c4f09fc4-7c10-4f35-964d-ed183d7691d7'::uuid;
  v_a26 uuid := '37beb83c-2042-4fdd-9496-a3bf7acdf36f'::uuid;
  v_a39 uuid := '05b04cca-e60d-4260-a2d0-713ccbc3be56'::uuid;
  v_prev_batch text := current_setting('resolve.owner_release_batch', true);
  v_ok_a26 boolean;
  v_ok_a39 boolean;
  v_notifs_before int;
  v_notifs_after int;
BEGIN
  IF (
    SELECT count(*) FROM public.ao_home_plan_cards pc
    JOIN public.owner_reviews r ON r.id = pc.owner_review_id
    WHERE pc.id IN (v_a26, v_a39)
      AND pc.property_id = v_property
      AND pc.program_id = v_program
      AND pc.join_outcome = 'locked'
      AND pc.unlocked_at IS NULL
      AND pc.owner_completed_at IS NULL
      AND r.status = 'prepared'
      AND r.responded_at IS NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'Preflight failed: expected both A26 and A39 at 3400 N Fern Avenue to be locked and prepared.';
  END IF;

  SELECT count(*)::int INTO v_notifs_before
  FROM public.owner_notifications
  WHERE program_id = v_program;

  -- Suppress notify_owner_of_review() so unlocking creates zero owner notices or emails.
  PERFORM set_config('resolve.owner_release_batch', 'on', true);
  v_ok_a26 := private.ao_unlock(v_a26, v_actor);
  v_ok_a39 := private.ao_unlock(v_a39, v_actor);
  PERFORM set_config('resolve.owner_release_batch', coalesce(v_prev_batch, ''), true);

  IF NOT coalesce(v_ok_a26, false) OR NOT coalesce(v_ok_a39, false) THEN
    RAISE EXCEPTION 'Unlock failed for one or both target cards (A26=%, A39=%).', v_ok_a26, v_ok_a39;
  END IF;

  -- Clear reminder/cutoff clocks on these two cards so ao_process_clocks() never sends automatic reminder emails.
  UPDATE public.ao_home_plan_cards
  SET reminder_at = NULL, cutoff_at = NULL
  WHERE id IN (v_a26, v_a39)
    AND property_id = v_property
    AND program_id = v_program;

  SELECT count(*)::int INTO v_notifs_after
  FROM public.owner_notifications
  WHERE program_id = v_program;

  IF v_notifs_after <> v_notifs_before THEN
    RAISE EXCEPTION 'Aborting: unexpected owner notification created during silent card unlock (% -> %).', v_notifs_before, v_notifs_after;
  END IF;

  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
  VALUES (
    v_actor,
    'ao.manual_card_unlock',
    'property',
    v_property,
    '3400 N Fern Avenue',
    'Approved silent unlock of A26 (floor-plan review) and A39 (homeowner service agreement) for 3400 N Fern Avenue; prerequisite work already completed.',
    jsonb_build_object(
      'programId', v_program,
      'cards', jsonb_build_array(
        jsonb_build_object('code', 'A26', 'planCardId', v_a26, 'unlockedAt', null, 'reviewStatus', 'prepared'),
        jsonb_build_object('code', 'A39', 'planCardId', v_a39, 'unlockedAt', null, 'reviewStatus', 'prepared')
      )
    ),
    jsonb_build_object(
      'programId', v_program,
      'noticesCreated', 0,
      'remindersCleared', true,
      'cards', jsonb_build_array(
        jsonb_build_object('code', 'A26', 'planCardId', v_a26, 'reviewStatus', 'awaiting_owner'),
        jsonb_build_object('code', 'A39', 'planCardId', v_a39, 'reviewStatus', 'awaiting_owner')
      )
    )
  );
END $$;