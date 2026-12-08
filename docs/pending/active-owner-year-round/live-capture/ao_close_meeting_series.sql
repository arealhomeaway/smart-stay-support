CREATE OR REPLACE FUNCTION public.ao_close_meeting_series(_plan_card uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid:=auth.uid(); pc public.ao_home_plan_cards; editor boolean; prev_flag text;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=_plan_card FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.ao_library_cards c WHERE c.id=pc.card_id AND c.repeat_rule='weekly_manual_close') THEN
    RAISE EXCEPTION 'This is not an open weekly check-in series.';
  END IF;
  editor:=private.ao_is_editor(uid);
  IF NOT (editor OR private.owner_current_property_for_actor(uid,pc.property_id,pc.program_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
  END IF;
  IF pc.owner_completed_at IS NOT NULL THEN RETURN false; END IF;
  IF NOT editor AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.card_id=pc.id AND s.program_id=pc.program_id AND s.actor_id=uid) THEN
    RAISE EXCEPTION 'Log a check-in before closing the series.';
  END IF;
  UPDATE public.ao_home_plan_cards SET owner_completed_at=now() WHERE id=pc.id;
  prev_flag:=current_setting('resolve.ao_engine_item_update',true);
  PERFORM set_config('resolve.ao_engine_item_update','on',true);
  UPDATE public.owner_reviews SET status='answered',responded_at=coalesce(responded_at,now()),updated_at=now() WHERE id=pc.owner_review_id;
  PERFORM set_config('resolve.ao_engine_item_update',coalesce(prev_flag,''),true);
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  VALUES(uid,CASE WHEN editor THEN 'Active Owner editor' ELSE 'Homeowner' END,'ao_weekly_series_closed','ao_home_plan_card',pc.id,'Weekly check-ins',
    CASE WHEN editor THEN 'Staff closed the series' ELSE 'Homeowner marked the last check-in' END,
    jsonb_build_object('completed',false),jsonb_build_object('completed',true));
  RETURN true;
END $function$
