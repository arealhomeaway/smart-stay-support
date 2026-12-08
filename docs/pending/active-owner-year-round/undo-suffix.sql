DROP FUNCTION private.ao_validate_repeat_source(uuid,uuid,jsonb);
ALTER TABLE public.ao_library_cards DROP CONSTRAINT ao_library_cards_repeat_rule_check;
ALTER TABLE public.ao_library_cards ADD CONSTRAINT ao_library_cards_repeat_rule_check CHECK (
  repeat_rule IN ('once','weekly_manual_close') AND (repeat_rule<>'weekly_manual_close' OR meeting_type='weekly')
);
ALTER TABLE public.owner_work_saves DROP COLUMN work_date;
ALTER TABLE public.ao_contributions DROP COLUMN title_snapshot;
DROP TABLE private.active_owner_year_round_backup;
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
VALUES(NULL,'Admin-approved database change','active_owner_year_round_undone','active_owner_year_round','a6600000-0000-4000-8000-000000000066','Active Owner year-round',jsonb_build_object('restored',true));
