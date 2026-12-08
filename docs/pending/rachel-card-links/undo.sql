-- Refuses if guest instructions has any owner activity.
DO $g$ BEGIN
  IF EXISTS (SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.id='c9c4dc14-0de5-489d-a944-8f1a8c4090fb' AND (pc.owner_completed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.ao_contributions x WHERE x.plan_card_id=pc.id) OR EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.review_id=pc.owner_review_id))) THEN
    RAISE EXCEPTION 'Rachel already worked on guest instructions. Keep it.'; END IF;
END $g$;
UPDATE public.ao_home_plan_cards SET linked_task_id=NULL WHERE id IN ('1d2251de-e63e-4349-b9af-2474849c1edc','a6155c71-23bb-4a02-9816-dede2da02501','0a99793c-258f-4c5f-85c0-a70fd63272f6') AND unlocked_at IS NULL;
UPDATE public.ao_home_plan_cards SET unlocked_at=NULL, unlocked_by=NULL, deadline_at=NULL, reminder_at=NULL, cutoff_at=NULL WHERE id='c9c4dc14-0de5-489d-a944-8f1a8c4090fb';
SELECT set_config('resolve.ao_engine_item_update','on',true);
UPDATE public.owner_reviews r SET status='prepared', available_from=NULL, respond_by=NULL FROM public.ao_home_plan_cards pc WHERE pc.id='c9c4dc14-0de5-489d-a944-8f1a8c4090fb' AND r.id=pc.owner_review_id;
