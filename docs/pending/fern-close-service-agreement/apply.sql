-- Staged data change: close only A39 for 3400 N Fern Avenue as staff, done outside Resolve.
-- Apply only after: Approved: apply fern-close-service-agreement
-- No owner completion, hours, notices, emails, onboarding task changes, or other card changes.

DO $$
DECLARE
  v_actor uuid := '98bd6696-4018-4965-b645-0471c5ae3925'::uuid;
  v_property uuid := 'e0fc2763-1186-4b5a-9866-2bd9ff86f55d'::uuid;
  v_program uuid := 'c4f09fc4-7c10-4f35-964d-ed183d7691d7'::uuid;
  v_review uuid := '0d2f3573-7c6a-40b9-b390-c78d66600546'::uuid;
  v_card uuid := '05b04cca-e60d-4260-a2d0-713ccbc3be56'::uuid;
  v_expected timestamptz := '2026-12-29 21:23:26.077644+00'::timestamptz;
  v_reason text := 'Completed outside Resolve: the Property Management Agreement was countersigned on Dec 16.';
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_prev_batch text := current_setting('resolve.owner_release_batch', true);
  v_notifs_before int;
  v_notifs_after int;
  v_closed_id uuid;
  v_closed_at timestamptz;
  v_changed int;
BEGIN
  IF md5(pg_get_functiondef('public.close_owner_opportunity(uuid,timestamp with time zone,text)'::regprocedure)) IS DISTINCT FROM 'a384d1833a7d9daba4710550d05d7053'
     OR md5(pg_get_functiondef('public.notify_owner_of_review()'::regprocedure)) IS DISTINCT FROM '6df7443f26c1a836f752b0997205753c'
     OR md5(pg_get_functiondef('private.guard_owner_lifecycle_writes()'::regprocedure)) IS DISTINCT FROM '8957c4a29dc1fb541772ec12c3bfa63b' THEN
    RAISE EXCEPTION 'Preflight failed: an Active Owner close or portal function changed since staging.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.owner_reviews r
    JOIN public.ao_home_plan_cards pc ON pc.owner_review_id = r.id
    JOIN public.owner_programs p ON p.id = r.program_id
    WHERE r.id = v_review AND pc.id = v_card
      AND r.property_id = v_property AND r.program_id = v_program
      AND pc.property_id = v_property AND pc.program_id = v_program
      AND r.title = 'Review and sign the homeowner service agreement'
      AND r.status = 'awaiting_owner' AND r.closed_at IS NULL
      AND r.responded_at IS NULL AND r.owner_decision IS NULL AND r.owner_response IS NULL
      AND r.archived_at IS NULL AND r.updated_at = v_expected
      AND r.is_demo = false AND p.status = 'active' AND p.archived_at IS NULL AND p.is_demo = false
      AND pc.join_outcome = 'locked' AND pc.unlocked_at = '2026-12-29 21:23:26.077644+00'::timestamptz
      AND pc.expired_at IS NULL AND pc.owner_completed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: A39 is no longer in the exact open, unanswered state captured for this change.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.onboarding_tasks
    WHERE id = '0f064f47-a557-43fb-831c-1ee7e63f22ba'
      AND property_id = v_property AND status = 'open' AND completed_at IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM public.onboarding_tasks
    WHERE id = '3be0a421-7355-4ddd-9d6d-540ddf440127'
      AND property_id = v_property AND status = 'complete'
      AND completed_at = '2026-12-16 20:38:09.829171+00'::timestamptz
  ) THEN
    RAISE EXCEPTION 'Preflight failed: the linked DocuSign task or completed countersign task changed.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.owner_time_entries WHERE review_id = v_review)
     OR EXISTS (SELECT 1 FROM public.ao_contributions WHERE plan_card_id = v_card)
     OR EXISTS (SELECT 1 FROM public.owner_work_saves WHERE card_id = v_card)
     OR EXISTS (SELECT 1 FROM public.owner_request_messages WHERE review_id = v_review) THEN
    RAISE EXCEPTION 'Preflight failed: A39 now has owner activity. Do not close it through this staged change.';
  END IF;

  SELECT count(*)::int INTO v_notifs_before FROM public.owner_notifications WHERE review_id = v_review;

  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('resolve.owner_release_batch', 'on', true);

  v_closed_id := public.close_owner_opportunity(v_review, v_expected, v_reason);
  IF v_closed_id IS DISTINCT FROM v_review THEN
    RAISE EXCEPTION 'The staff close action did not confirm the A39 review.';
  END IF;

  SELECT closed_at INTO v_closed_at
  FROM public.owner_reviews
  WHERE id = v_review AND status = 'closed' AND closed_at IS NOT NULL
    AND responded_at IS NULL AND owner_decision IS NULL AND owner_response IS NULL;
  IF v_closed_at IS NULL THEN
    RAISE EXCEPTION 'The A39 review did not reach the expected staff-closed state.';
  END IF;

  -- portalCardView treats expired_at as Closed, while owner_completed_at remains NULL.
  -- This removes the card from open work without recording an owner completion.
  UPDATE public.ao_home_plan_cards
  SET expired_at = v_closed_at
  WHERE id = v_card AND owner_review_id = v_review
    AND expired_at IS NULL AND owner_completed_at IS NULL;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed <> 1 THEN
    RAISE EXCEPTION 'The A39 plan card changed before its closed marker could be saved.';
  END IF;

  SELECT count(*)::int INTO v_notifs_after FROM public.owner_notifications WHERE review_id = v_review;
  IF v_notifs_after <> v_notifs_before THEN
    RAISE EXCEPTION 'Aborting: an owner notice was queued while closing A39 (% -> %).', v_notifs_before, v_notifs_after;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.owner_program_events
    WHERE review_id = v_review AND kind = 'opportunity_closed'
      AND actor_id = v_actor AND reason = v_reason AND new_value = 'closed'
  ) THEN
    RAISE EXCEPTION 'The staff closure history was not recorded.';
  END IF;

  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
  VALUES (
    v_actor,
    'ao.staff_card_closed',
    'owner_review',
    v_review,
    'Review and sign the homeowner service agreement',
    v_reason,
    jsonb_build_object(
      'programId', v_program, 'propertyId', v_property, 'planCardId', v_card,
      'reviewStatus', 'awaiting_owner', 'reviewUpdatedAt', v_expected,
      'cardExpiredAt', null, 'ownerCompletedAt', null,
      'linkedTaskStatus', 'open', 'countersignTaskStatus', 'complete'
    ),
    jsonb_build_object(
      'reviewStatus', 'closed', 'closedAt', v_closed_at, 'cardExpiredAt', v_closed_at,
      'ownerCompletedAt', null, 'ownerResponse', null,
      'noticesCreated', 0, 'hoursChanged', false, 'onboardingTasksChanged', false,
      'otherCardsChanged', false
    )
  );

  PERFORM set_config('resolve.owner_release_batch', coalesce(v_prev_batch, ''), true);
  PERFORM set_config('request.jwt.claim.sub', coalesce(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', coalesce(v_prev_claims, ''), true);
END $$;
