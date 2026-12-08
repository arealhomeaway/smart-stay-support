-- Existing enabled homes receive the new pricing card once; no demo rows are created.
DO $add$
DECLARE p record; card_id constant uuid:='a6600000-0000-4000-8000-000000000066';
BEGIN
  FOR p IN
    SELECT s.property_id,op.id AS program_id
    FROM public.ao_home_plan_settings s JOIN public.owner_programs op ON op.id=s.program_id
    JOIN public.properties h ON h.id=s.property_id
    WHERE s.automated AND op.is_demo=false AND h.is_demo=false AND op.archived_at IS NULL AND op.included_in_goal
    ORDER BY s.property_id
  LOOP
    IF NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.program_id=p.program_id AND pc.property_id=p.property_id AND pc.card_id=card_id) THEN
      PERFORM private.ao_add_plan_card(p.property_id,p.program_id,card_id,'open',NULL,'{}'::jsonb,NULL);
    END IF;
  END LOOP;
END $add$;

-- Reused repeat cards become available from day one. Their sources remain real home records.
DO $unlock$
DECLARE pc public.ao_home_plan_cards;
BEGIN
  FOR pc IN SELECT p.* FROM public.ao_home_plan_cards p JOIN public.ao_library_cards c ON c.id=p.card_id
    WHERE c.code IN ('N10','A14') AND p.join_outcome='locked' AND p.unlocked_at IS NULL AND p.owner_completed_at IS NULL ORDER BY p.id
  LOOP PERFORM private.ao_unlock(pc.id,NULL); END LOOP;
END $unlock$;

INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
VALUES(NULL,'Admin-approved database change','active_owner_year_round_applied','active_owner_year_round','a6600000-0000-4000-8000-000000000066','Active Owner year-round',
  jsonb_build_object('essentialsHomes',3,'applianceVerificationHomes',3,'repeatCards',3,'yearByWorkDate',true,'ownerWorkAndStayReaders',true));
