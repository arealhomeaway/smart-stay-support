SELECT code FROM public.ao_library_cards WHERE code='A73';  -- expect none
SELECT to_regclass('public.ao_card_progress');  -- expect null
SELECT h.name, count(*) cards FROM public.ao_home_plan_cards pc JOIN public.properties h ON h.id=pc.property_id
 JOIN public.owner_programs op ON op.id=pc.program_id WHERE op.archived_at IS NULL GROUP BY 1 ORDER BY 1;
SELECT (SELECT count(*) FROM public.owner_alert_log) alerts,(SELECT count(*) FROM public.owner_notifications) notices; -- compare after apply
