CREATE OR REPLACE FUNCTION public.read_owner_work_history(_program uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result jsonb; owner_access boolean:=private.owner_program_readable(auth.uid(),_program,false);
BEGIN
 IF NOT (coalesce(owner_access,false) OR private.is_staff(auth.uid())) OR (private.is_synthetic_account() AND NOT EXISTS(SELECT 1 FROM public.owner_programs WHERE id=_program AND is_demo)) THEN
  RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
 END IF;
 WITH hours AS (
  SELECT e.*,EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL) AS superseded
  FROM public.owner_time_entries e JOIN public.owner_programs p ON p.id=e.program_id
  WHERE e.program_id=_program AND e.is_demo=p.is_demo AND e.archived_at IS NULL
 ), rows AS (
 SELECT jsonb_build_object('id',e.id,'entryId',e.id,'reviewId',e.review_id,'saveId',s.id,'source',coalesce(s.source,'work'),'cardId',s.card_id,
 'title',coalesce(s.title,e.activity),'kind',CASE WHEN s.card_id IS NOT NULL THEN 'Card' ELSE 'Added work' END,
 'date',e.entry_date,'savedAt',e.created_at,'activity',concat_ws(E'\n',e.activity,nullif(s.field_values->>'link','')),'minutes',e.minutes,'superseded',e.superseded,
 'actorId',e.owner_user_id,'values',coalesce(s.field_values,'{}'::jsonb),'files',coalesce(s.files,'[]'::jsonb),
 'paths',coalesce(e.attachment_paths,'[]'::jsonb),'propertyIds',coalesce((SELECT jsonb_agg(property_id) FROM public.owner_time_entry_properties WHERE entry_id=e.id),'[]'::jsonb),
 'flagged',e.flagged) AS row FROM hours e LEFT JOIN LATERAL(SELECT * FROM public.owner_work_saves z WHERE z.entry_id=e.id ORDER BY saved_at DESC LIMIT 1) s ON true
 UNION ALL
 SELECT jsonb_build_object('id',s.id,'entryId',NULL,'saveId',s.id,'source',s.source,'cardId',s.card_id,'title',s.title,'kind',CASE WHEN s.card_id IS NULL THEN 'Added work' ELSE 'Card' END,
 'date',s.saved_at AT TIME ZONE 'America/Chicago','savedAt',s.saved_at,'activity',concat_ws(E'\n',s.field_values->>'activity',nullif(s.field_values->>'link','')),'minutes',0,
 'superseded',EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.supersedes=s.id),'actorId',s.actor_id,'values',s.field_values,'files',s.files,'paths','[]'::jsonb,'propertyIds',to_jsonb(s.property_ids),'flagged',s.flagged)
 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.entry_id IS NULL
 UNION ALL
 SELECT jsonb_build_object('id',c.id,'entryId',NULL,'saveId',NULL,'source','plan','cardId',c.plan_card_id,'title',l.title,'kind','Card',
 'date',c.submitted_at AT TIME ZONE 'America/Chicago','savedAt',c.submitted_at,'activity',coalesce(c.field_values->>'activity',c.field_values::text),'minutes',0,
 'superseded',false,'reviewId',(SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc WHERE pc.id=c.plan_card_id),'actorId',c.submitted_by,'values',c.field_values,'files',c.files,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(c.property_id),'flagged',false)
 FROM public.ao_contributions c JOIN public.ao_library_cards l ON l.id=c.card_id
 WHERE c.program_id=_program AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.source='plan' AND s.card_id=c.plan_card_id)
 UNION ALL
 SELECT jsonb_build_object('id',r.id,'entryId',NULL,'saveId',NULL,'source','review','cardId',r.id,'title',r.title,'kind','Card','date',r.responded_at,
 'savedAt',r.responded_at,'activity',r.owner_response,'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,
 'propertyIds',CASE WHEN r.property_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(r.property_id) END,'flagged',false)
 FROM public.owner_reviews r WHERE r.program_id=_program AND r.responded_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.owner_review_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=r.id)
 UNION ALL
 SELECT jsonb_build_object('id',w.id,'entryId',NULL,'saveId',NULL,'source','opportunity','cardId',w.id,'title',w.title,'kind','Card',
 'date',coalesce(w.completed_at,w.responded_at),'savedAt',coalesce(w.completed_at,w.responded_at),'activity',coalesce(w.owner_response->-1->>'text',''),
 'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(w.property_id),'flagged',false)
 FROM public.work_items w WHERE w.program_id=_program AND w.kind='opportunity' AND (w.completed_at IS NOT NULL OR w.responded_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=w.id)
 ) SELECT coalesce(jsonb_agg(row ORDER BY row->>'savedAt' DESC,row->>'id'),'[]'::jsonb) INTO result FROM rows;
 RETURN result;
END $function$
