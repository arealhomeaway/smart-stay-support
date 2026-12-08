-- Existing enabled homes receive the new pricing card once; no demo rows are created.
DO $add$
DECLARE p record; pricing_card_id constant uuid:='a6600000-0000-4000-8000-000000000066';
  previous_release_flag text:=current_setting('resolve.owner_release_batch',true);
BEGIN
  PERFORM set_config('resolve.owner_release_batch','on',true);
  FOR p IN
    SELECT s.property_id,op.id AS program_id
    FROM public.ao_home_plan_settings s
    JOIN public.owner_program_properties e ON e.property_id=s.property_id
      AND e.inclusion_status='included' AND e.archived_at IS NULL AND e.is_demo=false
    JOIN public.owner_programs op ON op.id=e.program_id
    JOIN public.properties h ON h.id=s.property_id AND h.owner_record_id=op.owner_record_id
    WHERE s.automated AND op.is_demo=false AND h.is_demo=false
      AND op.archived_at IS NULL AND h.archived_at IS NULL
    ORDER BY s.property_id
  LOOP
    IF NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.program_id=p.program_id AND pc.property_id=p.property_id AND pc.card_id=pricing_card_id) THEN
      PERFORM private.ao_add_plan_card(p.property_id,p.program_id,pricing_card_id,'open',NULL,'{}'::jsonb,NULL);
    END IF;
  END LOOP;
  PERFORM set_config('resolve.owner_release_batch',coalesce(previous_release_flag,''),true);
END $add$;

-- Reused repeat cards become available from day one. Their sources remain real home records.
DO $unlock$
DECLARE pc public.ao_home_plan_cards;
  previous_release_flag text:=current_setting('resolve.owner_release_batch',true);
BEGIN
  PERFORM set_config('resolve.owner_release_batch','on',true);
  FOR pc IN SELECT p.* FROM public.ao_home_plan_cards p JOIN public.ao_library_cards c ON c.id=p.card_id
    WHERE c.code IN ('N10','A14') AND p.join_outcome='locked' AND p.unlocked_at IS NULL AND p.owner_completed_at IS NULL ORDER BY p.id
  LOOP PERFORM private.ao_unlock(pc.id,NULL); END LOOP;
  PERFORM set_config('resolve.owner_release_batch',coalesce(previous_release_flag,''),true);
END $unlock$;

INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
VALUES(NULL,'Admin-approved database change','active_owner_year_round_applied','active_owner_year_round','a6600000-0000-4000-8000-000000000066','Active Owner year-round',
  jsonb_build_object('essentialsHomes',3,'applianceVerificationHomes',3,'repeatCards',3,'yearByWorkDate',true,'ownerWorkAndStayReaders',true));
