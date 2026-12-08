-- Read-only post-apply audit for active-owner-meetings.
SELECT c.code,c.title,c.meeting_type,c.repeat_rule,c.status,c.lock_rule,c.stage_window,
  count(pc.id)::int AS plan_rows,
  count(pc.id) FILTER (WHERE pc.join_outcome='open' AND pc.unlocked_at IS NOT NULL)::int AS open_rows,
  count(pc.id) FILTER (WHERE pc.owner_completed_at IS NOT NULL OR pc.deadline_at IS NOT NULL OR pc.expired_at IS NOT NULL)::int AS completed_or_dated_rows
FROM public.ao_library_cards c LEFT JOIN public.ao_home_plan_cards pc ON pc.card_id=c.id
WHERE c.code IN ('A60','A61','A62','A63','A64','A65')
GROUP BY c.id ORDER BY c.code;

SELECT c.code,c.status,c.retired_at,c.version,
  count(pc.id)::int AS plan_rows,
  count(pc.id) FILTER (WHERE pc.join_outcome='already_covered' AND pc.covered_reason='replaced_by_active_owner_meeting_cards')::int AS replaced_rows
FROM public.ao_library_cards c LEFT JOIN public.ao_home_plan_cards pc ON pc.card_id=c.id
WHERE c.code IN ('A31','A33') GROUP BY c.id ORDER BY c.code;

SELECT count(*)::int AS new_card_notifications
FROM public.owner_notifications n
JOIN public.ao_home_plan_cards pc ON pc.owner_review_id=n.review_id
JOIN public.ao_library_cards c ON c.id=pc.card_id
WHERE c.code IN ('A60','A61','A62','A63','A64','A65');

SELECT count(*)::int AS enabled_homes
FROM public.owner_program_properties opp
JOIN public.owner_programs op ON op.id=opp.program_id AND op.status='active' AND op.archived_at IS NULL
JOIN public.ao_home_plan_settings s ON s.property_id=opp.property_id AND s.automated
WHERE opp.archived_at IS NULL AND opp.inclusion_status='included';

SELECT p.oid::regprocedure::text AS signature,
  has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
  has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
  encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE (n.nspname='public' AND p.oid::regprocedure::text IN ('ao_close_meeting_series(uuid)','ao_submit_card(uuid,jsonb,jsonb)','ao_process_clocks(timestamp with time zone)'))
   OR (n.nspname='private' AND p.oid::regprocedure::text IN ('private.ao_add_plan_card(uuid,uuid,uuid,text,uuid,jsonb,uuid)','private.ao_plan_outcomes(uuid,uuid[])'))
ORDER BY 1;

SELECT id,actor_label,action,entity_label,created_at
FROM public.audit_log WHERE action='active_owner_meeting_cards_applied'
ORDER BY created_at DESC LIMIT 1;
