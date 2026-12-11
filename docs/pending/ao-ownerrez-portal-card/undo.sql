-- Retires A73 and removes only untouched plan rows; owner answers and progress on answered rows are kept.
UPDATE public.ao_library_cards SET status='retired',version=version+1,updated_at=now() WHERE code='A73';
DELETE FROM public.ao_home_plan_cards pc USING public.ao_library_cards c WHERE c.id=pc.card_id AND c.code='A73'
  AND pc.owner_completed_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.ao_contributions x WHERE x.plan_card_id=pc.id)
  AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.card_id=pc.id)
  AND NOT EXISTS(SELECT 1 FROM public.ao_card_progress g WHERE g.plan_card_id=pc.id);
-- The progress table and its two functions stay (additive); the app ignores them once A73 is retired.
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label) VALUES(NULL,'Admin-approved undo','ao_ownerrez_portal_card_undone','ao_library_cards','Learn the OwnerRez Owner Portal');
