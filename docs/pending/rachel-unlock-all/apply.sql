-- Unlock Rachel Ramsey's 10 remaining locked cards (property e0fc2763-1186-4b5a-9866-2bd9ff86f55d) via the canonical engine unlock.
BEGIN;
DO $$
DECLARE r record; n int := 0; actor uuid;
BEGIN
  SELECT id INTO actor FROM auth.users WHERE email = 'emily.jimenez@arealhomeaway.com';
  IF actor IS NULL THEN RAISE EXCEPTION 'Approver account not found'; END IF;
  FOR r IN SELECT c.id FROM public.ao_home_plan_cards c
    WHERE c.property_id = 'e0fc2763-1186-4b5a-9866-2bd9ff86f55d' AND c.join_outcome = 'locked'
      AND c.unlocked_at IS NULL AND c.owner_completed_at IS NULL AND c.expired_at IS NULL AND c.covered_reason IS NULL
  LOOP
    IF private.ao_unlock(r.id, actor) THEN n := n + 1; END IF;
  END LOOP;
  IF n <> 10 THEN RAISE EXCEPTION 'Expected 10 unlocks, got %', n; END IF;
END $$;
COMMIT;
