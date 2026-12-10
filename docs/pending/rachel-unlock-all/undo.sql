-- Relock only cards unlocked by this package today that the owner has not yet started.
UPDATE public.ao_home_plan_cards SET unlocked_at=NULL, unlocked_by=NULL, deadline_at=NULL, reminder_at=NULL, cutoff_at=NULL
WHERE property_id='e0fc2763-1186-4b5a-9866-2bd9ff86f55d' AND join_outcome='locked' AND owner_completed_at IS NULL
  AND unlocked_at::date = '2026-12-10';
