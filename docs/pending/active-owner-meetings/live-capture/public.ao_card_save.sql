CREATE OR REPLACE FUNCTION public.ao_card_save(_card_id uuid, _patch jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.ao_library_cards; uid uuid := auth.uid();
BEGIN
  IF NOT private.ao_is_editor(uid) THEN RAISE EXCEPTION 'Only Admin or Onboarding Director can edit the card library' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.ao_library_cards WHERE id = _card_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Card not found'; END IF;
  IF _patch ?| ARRAY['id','code','status','version','created_at','retired_at','updated_by','updated_at'] THEN
    RAISE EXCEPTION 'These fields cannot be edited here';
  END IF;
  c := jsonb_populate_record(c, _patch);
  UPDATE public.ao_library_cards SET
    title = c.title, what_text = c.what_text, why_text = c.why_text, how_text = c.how_text,
    required_output = c.required_output, documentation_note = c.documentation_note,
    est_hours_min = c.est_hours_min, est_hours_max = c.est_hours_max, lane = c.lane, stage_window = c.stage_window,
    team_needs_this = c.team_needs_this, lock_rule = c.lock_rule, linked_template_task_ids = c.linked_template_task_ids,
    card_group = c.card_group, event_triggered = c.event_triggered, opens_text = c.opens_text,
    deadline_text = c.deadline_text, deadline_business_days = c.deadline_business_days,
    deadline_calendar_days = c.deadline_calendar_days, cutoff_rule = c.cutoff_rule,
    cutoff_business_days = c.cutoff_business_days, takeover_text = c.takeover_text, output_fields = c.output_fields,
    version = version + 1, updated_by = uid, updated_at = now()
  WHERE id = _card_id RETURNING * INTO c;
  INSERT INTO public.ao_library_card_history(card_id, version, snapshot, changed_by) VALUES (c.id, c.version, to_jsonb(c), uid);
  RETURN c.version;
END $function$
