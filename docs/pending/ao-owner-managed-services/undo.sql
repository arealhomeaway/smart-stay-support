-- Removes only untouched new plan rows; keeps any owner answers and retires the cards instead.
UPDATE public.ao_library_cards SET status='retired',version=version+1,updated_at=now() WHERE code IN ('A67','A68','A69','A70','A71','A72');
DELETE FROM public.ao_home_plan_cards pc USING public.ao_library_cards c WHERE c.id=pc.card_id AND c.code IN ('A67','A68','A69','A70','A71','A72')
  AND pc.owner_completed_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.ao_contributions x WHERE x.plan_card_id=pc.id)
  AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.card_id=pc.id);
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label) VALUES(NULL,'Admin-approved undo','ao_owner_managed_services_undone','ao_library_cards','Owner-managed service cards');
