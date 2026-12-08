DO $apply$
DECLARE f text;
BEGIN
SELECT pg_get_functiondef('public.end_my_shift(text,timestamptz,jsonb,boolean,boolean)'::regprocedure) INTO f;
IF md5(f)<>'7cd821b9bfe4f5e358876035ddb50811' THEN RAISE EXCEPTION 'Handoff definition drift'; END IF;
f:=replace(f,$old$  v_kind text := coalesce(_kind, 'end_of_shift');$old$,$new$  v_immediate boolean := false;
  v_note text;
  v_person text;
  v_expected uuid;
  v_kind text := coalesce(_kind, 'end_of_shift');$new$);
f:=replace(f,$old$  SELECT CASE WHEN fr.code LIKE 'ge\_%' THEN 'guest_experience' ELSE 'property_operations' END$old$,$new$  v_immediate := EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x WHERE x->>'immediate' = 'true');
  IF v_immediate AND (v_kind <> 'end_of_shift' OR EXISTS(SELECT 1 FROM jsonb_array_elements(v_items) x WHERE x->>'immediate' IS DISTINCT FROM 'true')) THEN
    RAISE EXCEPTION 'Immediate handoffs must be one consistent shift batch.';
  END IF;
  -- Lock in a stable order so overlapping batches cannot deadlock.
  PERFORM id FROM public.tickets WHERE id IN (SELECT (x->>'ticket_id')::uuid FROM jsonb_array_elements(v_items) x) ORDER BY id FOR UPDATE;

  SELECT CASE WHEN fr.code LIKE 'ge\_%' THEN 'guest_experience' ELSE 'property_operations' END$new$);
f:=replace(f,$old$    v_done := btrim(coalesce(v_item->>'done', ''));
    v_next := btrim(coalesce(v_item->>'next_step', ''));
    v_due := nullif(v_item->>'due_at', '')::timestamptz;
    IF v_done = '' THEN RAISE EXCEPTION 'Write what is done so far on ticket %.', v_ref; END IF;
    IF v_next = '' THEN RAISE EXCEPTION 'Write the next step on ticket %.', v_ref; END IF;
    IF v_due IS NULL THEN RAISE EXCEPTION 'Choose when the next step on ticket % is due.', v_ref; END IF;
    IF length(v_done) > 2000 OR length(v_next) > 500 THEN
      RAISE EXCEPTION 'The note on ticket % is too long.', v_ref;
    END IF;$old$,$new$    v_note := btrim(coalesce(v_item->>'note', ''));
    IF v_immediate THEN
      IF length(v_note) > 2000 THEN RAISE EXCEPTION 'Keep the handoff note under 2000 characters.'; END IF;
      v_done := v_note;
      v_next := coalesce(v_t.next_action, 'Read the latest ticket updates');
      v_due := coalesce(v_t.next_action_due_at, v_t.action_due_at, v_t.due_at, now());
    ELSE
      v_done := btrim(coalesce(v_item->>'done', ''));
      v_next := btrim(coalesce(v_item->>'next_step', ''));
      v_due := nullif(v_item->>'due_at', '')::timestamptz;
      IF v_done = '' THEN RAISE EXCEPTION 'Write what is done so far on ticket %.', v_ref; END IF;
      IF v_next = '' THEN RAISE EXCEPTION 'Write the next step on ticket %.', v_ref; END IF;
      IF v_due IS NULL THEN RAISE EXCEPTION 'Choose when the next step on ticket % is due.', v_ref; END IF;
      IF length(v_done) > 2000 OR length(v_next) > 500 THEN RAISE EXCEPTION 'The note on ticket % is too long.', v_ref; END IF;
    END IF;$new$);
f:=replace(f,$old$    IF v_to_role IS NULL THEN$old$,$new$    IF v_immediate THEN
      SELECT d.user_id, d.role_code INTO v_expected, v_to_role
      FROM public.shift_handoff_defaults(v_at) d
      WHERE d.team = coalesce(v_team, 'supervisor');
      IF v_expected IS NULL OR v_to IS DISTINCT FROM v_expected THEN
        RAISE EXCEPTION 'The next person on the schedule changed. Refresh before handing off.';
      END IF;
      SELECT coalesce(nullif(full_name,''), 'Team member') INTO v_person FROM public.profiles WHERE id=v_to;
      v_person := coalesce(v_person,'Team member');
    END IF;
    IF v_to_role IS NULL THEN$new$);
f:=replace(f,$old$    UPDATE public.tickets
       SET handoff_status = 'pending',$old$,$new$    IF v_immediate THEN
      UPDATE public.handoffs SET status='accepted', responded_at=now(),
        response_reason='Ownership transferred immediately by sender', accepted_by=v_me, accepted_at=now()
      WHERE id=v_handoff;
      UPDATE public.tickets SET assigned_to=v_to, current_action_owner=v_to,
        record_owner=v_to, accountable_owner=v_to,
        guest_comm_owner=CASE WHEN guest_comm_owner=v_me THEN v_to ELSE guest_comm_owner END,
        handoff_status='accepted',pending_handoff_to=NULL,handoff_type='shift_coverage',
        handoff_note='Handed to '||v_person
      WHERE id=v_t.id;
      INSERT INTO public.ticket_activity(ticket_id,author_id,kind,event_type,body,from_owner,to_owner,is_demo)
      VALUES(v_t.id,v_me,'handoff','handoff_transferred',
        'Handed off to '||v_person||', next on '||CASE v_team WHEN 'guest_experience' THEN 'Team A' WHEN 'property_operations' THEN 'Team B' ELSE 'the team' END||'.'
        ||CASE WHEN v_note<>'' THEN ' Note: '||v_note ELSE '' END,
        v_me,v_to,coalesce(v_t.is_demo,false));
    ELSE
    UPDATE public.tickets
       SET handoff_status = 'pending',$new$);
f:=replace(f,$old$    v_ticket_ids := v_ticket_ids || v_t.id;$old$,$new$    END IF;

    v_ticket_ids := v_ticket_ids || v_t.id;$new$);
EXECUTE f;
SELECT pg_get_functiondef('private.breezeway_bridge_apply()'::regprocedure) INTO f;
IF md5(f)<>'02d4266d6d9b0ee9c5f64de149a5004c' THEN RAISE EXCEPTION 'Inspection definition drift'; END IF;
f:=replace(f,$old$_maint boolean := lower(coalesce(NEW.department, '')) = 'maintenance'$old$,$new$_maint boolean := lower(coalesce(NEW.department, '')) IN ('maintenance', 'inspection')$new$);
f:=replace(f,$old$coalesce(nullif(btrim(NEW.name), ''), 'Maintenance review'), 'due',$old$,$new$coalesce(nullif(btrim(NEW.name), ''), CASE WHEN lower(NEW.department)='inspection' THEN 'Inspection review' ELSE 'Maintenance review' END), 'due',$new$);
EXECUTE f;
END $apply$;
CREATE OR REPLACE FUNCTION public.operations_shift_handoff_ready() RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Only the team can hand off work.'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.operations_shift_handoff_ready() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.operations_shift_handoff_ready() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.record_operations_lead_contact(_id uuid,_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE l public.leads%ROWTYPE; at timestamptz:=now();
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_internal_staff(auth.uid()) THEN RAISE EXCEPTION 'Only Operations staff can work leads.'; END IF;
 SELECT * INTO l FROM public.leads WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR l.kind='direct_booking' OR l.stage IN ('converted','lost') THEN RAISE EXCEPTION 'This email lead is no longer open.'; END IF;
 IF NOT (l.source='email' OR l.source_detail->>'system'='outlook') THEN RAISE EXCEPTION 'This is not an email lead.'; END IF;
 IF _action NOT IN ('options','follow_up') THEN RAISE EXCEPTION 'Choose a lead action.'; END IF;
 IF _action='options' AND l.quote_sent_at IS NOT NULL THEN RAISE EXCEPTION 'Options were already recorded. Refresh.'; END IF;
 IF _action='follow_up' AND l.quote_sent_at IS NULL THEN RAISE EXCEPTION 'Send options first.'; END IF;
 UPDATE public.leads SET quote_sent_at=CASE WHEN _action='options' THEN at ELSE quote_sent_at END,
 last_contact_at=at,last_follow_up_at=CASE WHEN _action='follow_up' THEN at ELSE last_follow_up_at END,
 follow_up_due_at=at+interval '48 hours',next_follow_up_on=((at+interval '48 hours') AT TIME ZONE 'America/Chicago')::date,
 stage=CASE WHEN _action='options' THEN 'first_contact'::public.lead_stage ELSE stage END
 WHERE id=_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'You cannot update this lead.'; END IF;
 INSERT INTO public.lead_activity(lead_id,actor_id,channel,outcome,note)
 VALUES(_id,auth.uid(),'system',CASE WHEN _action='options' THEN 'Options sent' ELSE 'Follow-up logged' END,'Next follow-up in 2 days.');
 RETURN jsonb_build_object('id',_id,'follow_up_due_at',at+interval '48 hours');
END $$;
REVOKE ALL ON FUNCTION public.record_operations_lead_contact(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_operations_lead_contact(uuid,text) TO authenticated,service_role;
INSERT INTO public.audit_log(actor_id,action,entity_type,after_value) VALUES
('98bd6696-4018-4965-b645-0471c5ae3925','operations_immediate_shift_handoff_applied','automation',jsonb_build_object('package','operations-immediate-shift-handoff')),
('98bd6696-4018-4965-b645-0471c5ae3925','operations_inspection_reviews_applied','automation',jsonb_build_object('package','operations-inspection-reviews')),
('98bd6696-4018-4965-b645-0471c5ae3925','operations_email_leads_applied','automation',jsonb_build_object('package','operations-email-leads'));