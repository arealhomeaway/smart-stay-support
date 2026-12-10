SELECT count(*) AS locked_now FROM public.ao_home_plan_cards
WHERE property_id='e0fc2763-1186-4b5a-9866-2bd9ff86f55d' AND join_outcome='locked' AND unlocked_at IS NULL
  AND owner_completed_at IS NULL AND expired_at IS NULL AND covered_reason IS NULL; -- expect 10
