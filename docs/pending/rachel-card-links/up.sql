-- Rachel Ramsey: link three cards to their staff steps and open guest instructions now (Emily, Dec 8).
DO $g$ BEGIN
  IF (SELECT count(*) FROM public.ao_home_plan_cards WHERE id IN ('1d2251de-e63e-4349-b9af-2474849c1edc','a6155c71-23bb-4a02-9816-dede2da02501','0a99793c-258f-4c5f-85c0-a70fd63272f6','c9c4dc14-0de5-489d-a944-8f1a8c4090fb') AND join_outcome='locked' AND unlocked_at IS NULL AND linked_task_id IS NULL) <> 4 THEN
    RAISE EXCEPTION 'Rachel''s four cards changed. Stop and inspect.'; END IF;
END $g$;
UPDATE public.ao_home_plan_cards SET linked_task_id='83baa5b6-319f-42a5-b294-1bac3f75a337' WHERE id IN ('a6155c71-23bb-4a02-9816-dede2da02501','0a99793c-258f-4c5f-85c0-a70fd63272f6'); -- linens, kitchen -> Select essentials list
UPDATE public.ao_home_plan_cards SET linked_task_id='1fe21b22-1bf4-41db-9a89-3e1418ef3394' WHERE id='1d2251de-e63e-4349-b9af-2474849c1edc'; -- appliance records -> Meet the appliance delivery and test appliances
SELECT private.ao_unlock('c9c4dc14-0de5-489d-a944-8f1a8c4090fb', NULL); -- guest instructions: open now
