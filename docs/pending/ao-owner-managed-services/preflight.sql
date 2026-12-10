SELECT code FROM public.ao_library_cards WHERE code IN ('A67','A68','A69','A70','A71','A72');  -- expect none
SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname='ao_library_cards_repeat_rule_check';
SELECT h.name, count(*) cards FROM public.ao_home_plan_cards pc JOIN public.properties h ON h.id=pc.property_id
 JOIN public.owner_programs op ON op.id=pc.program_id WHERE op.archived_at IS NULL GROUP BY 1 ORDER BY 1;
SELECT count(*) FROM public.owner_alert_log WHERE created_at>now()-interval '1 hour'; -- compare after apply
