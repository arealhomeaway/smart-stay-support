-- Post-apply audit: exact intended changes and no unrelated authority/clock changes.
SELECT p.address_line1,t.id,t.title,t.status,t.completed_at,t.template_task_id,t.blocks_handoff
FROM public.onboarding_tasks t JOIN public.properties p ON p.id=t.property_id
WHERE t.id IN ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003') ORDER BY p.address_line1;
SELECT p.address_line1,pc.id AS plan_card_id,c.code,pc.linked_task_id,pc.join_outcome,pc.unlocked_at
FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id JOIN public.properties p ON p.id=pc.property_id
WHERE pc.id IN ('98ddfca4-3aca-4468-bd6f-9c745f620f64','5d1edf36-cb82-43ac-9077-b28f4ba4e9e9','a966bcbf-7d32-48c8-9b0c-128fed5d5885','e9e3690d-5034-4ba7-85f8-86c21e74e1cd','ac1a74d2-654d-4f95-af3b-7262a572e711','c421e297-69a6-478b-bbfa-ea1705447a3d','ab29149c-092b-4f19-b199-8569c0fbaeb8','68b098cb-0788-4502-9c60-b4aeec533343','4cf20c5f-4058-4ec0-bb03-191d340a4c5f') ORDER BY p.address_line1,c.code;
SELECT v.id,p.address_line1,v.status,v.completed_at,pc.join_outcome,pc.unlocked_at
FROM public.ao_appliance_verifications v JOIN public.properties p ON p.id=v.property_id JOIN public.ao_home_plan_cards pc ON pc.id=v.plan_card_id ORDER BY p.address_line1;
SELECT c.code,c.title,c.repeat_rule,c.lock_rule,count(pc.id) AS plan_rows,count(pc.owner_completed_at) AS completed
FROM public.ao_library_cards c LEFT JOIN public.ao_home_plan_cards pc ON pc.card_id=c.id WHERE c.code IN ('N10','A14','A66') GROUP BY c.id ORDER BY c.code;
SELECT code,title,repeat_rule,meeting_type,why_text,how_text,required_output,documentation_note FROM public.ao_library_cards WHERE code IN ('A60','A61','A62','A63','A64','A65') ORDER BY code;
SELECT 'notifications' AS kind,count(*) AS rows FROM public.owner_notifications n WHERE n.created_at>=(SELECT (payload->>'started_at')::timestamptz FROM private.active_owner_year_round_backup WHERE key='meta')
UNION ALL SELECT 'email jobs',count(*) FROM public.email_job_runs j WHERE j.started_at>=(SELECT (payload->>'started_at')::timestamptz FROM private.active_owner_year_round_backup WHERE key='meta');
SELECT p.proname,p.oid::regprocedure AS signature,encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS sha256
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE (n.nspname='public' AND p.proname IN ('ao_process_clocks','ao_unlock_now','log_owner_time_entry','owner_ticket_update_email_guard','block_demo_owner_notification_delivery','private_lock_dummy'))
   OR (n.nspname='private' AND p.proname IN ('ao_add_plan_card','ao_unlock','schedule_after_handoff')) ORDER BY 1,2::text;
SELECT key,left(payload::text,300) AS capture FROM private.active_owner_year_round_backup WHERE key='meta';
