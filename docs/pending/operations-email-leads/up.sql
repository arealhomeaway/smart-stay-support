BEGIN;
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
COMMIT;
