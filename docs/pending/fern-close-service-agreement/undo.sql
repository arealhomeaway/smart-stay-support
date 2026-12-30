-- Guarded undo for docs/pending/fern-close-service-agreement
-- Restores A39 to its captured open state only if no owner response, hours, answer, save, or conversation was added.
-- The original staff-close program event and audit history are retained.

DO $$
DECLARE
  v_actor uuid := '98bd6696-4018-4965-b645-0471c5ae3925'::uuid;
  v_review uuid := '0d2f3573-7c6a-40b9-b390-c78d66600546'::uuid;
  v_card uuid := '05b04cca-e60d-4260-a2d0-713ccbc3be56'::uuid;
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_prev_batch text := current_setting('resolve.owner_release_batch', true);
  v_notifs_before int;
  v_notifs_after int;
  v_changed int;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.owner_reviews r
    JOIN public.ao_home_plan_cards pc ON pc.owner_review_id = r.id
    WHERE r.id = v_review AND pc.id = v_card
      AND r.status = 'closed' AND r.closed_at IS NOT NULL
      AND r.responded_at IS NULL AND r.owner_decision IS NULL AND r.owner_response IS NULL
      AND r.archived_at IS NULL
      AND pc.expired_at = r.closed_at AND pc.owner_completed_at IS NULL
      AND pc.unlocked_at = '2026-12-29 21:23:26.077644+00'::timestamptz
  ) THEN
    RAISE EXCEPTION 'Cannot undo: A39 is no longer in the exact staff-closed state from this change.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.owner_time_entries WHERE review_id = v_review)
     OR EXISTS (SELECT 1 FROM public.ao_contributions WHERE plan_card_id = v_card)
     OR EXISTS (SELECT 1 FROM public.owner_work_saves WHERE card_id = v_card)
     OR EXISTS (SELECT 1 FROM public.owner_request_messages WHERE review_id = v_review) THEN
    RAISE EXCEPTION 'Cannot undo: A39 has later owner or conversation activity.';
  END IF;

  SELECT count(*)::int INTO v_notifs_before FROM public.owner_notifications WHERE review_id = v_review;

  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('resolve.owner_release_batch', 'on', true);

  UPDATE public.owner_reviews
  SET status = 'awaiting_owner', closed_at = NULL, updated_at = now()
  WHERE id = v_review AND status = 'closed' AND responded_at IS NULL;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed <> 1 THEN RAISE EXCEPTION 'Cannot undo: the A39 review changed before reopening.'; END IF;

  UPDATE public.ao_home_plan_cards
  SET expired_at = NULL
  WHERE id = v_card AND owner_review_id = v_review
    AND expired_at IS NOT NULL AND owner_completed_at IS NULL;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed <> 1 THEN RAISE EXCEPTION 'Cannot undo: the A39 plan card changed before reopening.'; END IF;

  SELECT count(*)::int INTO v_notifs_after FROM public.owner_notifications WHERE review_id = v_review;
  IF v_notifs_after <> v_notifs_before THEN
    RAISE EXCEPTION 'Cannot undo: reopening A39 queued an owner notice (% -> %).', v_notifs_before, v_notifs_after;
  END IF;

  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, reason, after_value)
  VALUES (
    v_actor,
    'ao.staff_card_close_undone',
    'owner_review',
    v_review,
    'Review and sign the homeowner service agreement',
    'Restored the captured open A39 state after the staff closure; no owner notice or owner completion was created.',
    jsonb_build_object('reviewStatus', 'awaiting_owner', 'closedAt', null, 'cardExpiredAt', null,
      'ownerCompletedAt', null, 'noticesCreated', 0, 'closeHistoryRetained', true)
  );

  PERFORM set_config('resolve.owner_release_batch', coalesce(v_prev_batch, ''), true);
  PERFORM set_config('request.jwt.claim.sub', coalesce(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', coalesce(v_prev_claims, ''), true);
END $$;
