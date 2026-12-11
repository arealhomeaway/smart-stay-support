-- Read only. Expect: rachel_card=1, review_closed=1, upcoming_cutoffs=0.
SELECT
 (SELECT count(*) FROM public.ao_home_plan_cards WHERE id='d9161664-bb36-444f-be5a-ce8b06e2fbc1'
   AND owner_review_id='07ef0c42-afbd-4607-a9b3-b886118bc3af' AND expired_at='2026-12-01 15:00:24.82981+00') rachel_card,
 (SELECT count(*) FROM public.owner_reviews WHERE id='07ef0c42-afbd-4607-a9b3-b886118bc3af' AND status='closed'
   AND outcome='Owner opportunity expired, ARHA completed' AND archived_at IS NULL) review_closed,
 (SELECT count(*) FROM public.ao_home_plan_cards WHERE cutoff_at IS NOT NULL AND expired_at IS NULL AND owner_completed_at IS NULL) upcoming_cutoffs;
