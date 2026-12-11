-- ao-no-auto-close: Active Owner cards never close by themselves. Reopen Rachel's guest-ready assessment card.
CREATE OR REPLACE FUNCTION public.ao_process_clocks(_now timestamp with time zone DEFAULT now())
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; reminders int := 0; demo boolean;
BEGIN
  -- ao-no-auto-close: no expiry and no ARHA takeover; only the one reminder remains.
  FOR r IN SELECT pc.*, c.title, p.owner_user_id, p.is_demo prog_demo, coalesce(pr.is_demo,false) prop_demo
    FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id = pc.card_id
    JOIN public.owner_programs p ON p.id = pc.program_id JOIN public.ao_home_plan_settings s ON s.property_id = pc.property_id AND s.automated
    LEFT JOIN public.properties pr ON pr.id = pc.property_id
    WHERE pc.unlocked_at IS NOT NULL AND pc.owner_completed_at IS NULL AND pc.expired_at IS NULL
      AND c.lane <> 'flexible' AND pc.deadline_at IS NOT NULL
      AND pc.reminder_at IS NOT NULL AND _now >= pc.reminder_at AND pc.reminder_sent_at IS NULL
    FOR UPDATE OF pc SKIP LOCKED
  LOOP
    demo := r.prog_demo OR r.prop_demo;
    UPDATE public.ao_home_plan_cards SET reminder_sent_at = _now WHERE id = r.id;
    INSERT INTO public.owner_notifications(program_id, owner_user_id, review_id, kind, priority, title, body, email_status, is_demo)
      VALUES (r.program_id, r.owner_user_id, r.owner_review_id, 'review_ready', 'p3', 'Reminder: ' || r.title,
              'This item is waiting on you.', CASE WHEN demo THEN 'skipped' ELSE 'pending' END, demo);
    reminders := reminders + 1;
  END LOOP;
  RETURN jsonb_build_object('reminders', reminders, 'expired', 0);
END $function$;

DO $reopen$
DECLARE ids uuid[] := ARRAY['d9161664-bb36-444f-be5a-ce8b06e2fbc1','92cef9da-1f17-4b97-abcf-dc135b54bc83','523c8339-dac0-4772-a837-3db2330b0cdc','220d8b5c-046a-460d-b59c-837c9d78d727','0b5c9439-d088-4bf7-861b-84f5db582a2e','9c4fb539-fee9-47f5-98f9-b2d42e106408','11ac8592-d56e-4595-9e71-0c2748e4d164','f2aaf160-7818-435a-bb13-16e1d9871ba8','ba8335dc-dd57-4ae2-8f95-673fd15fd1a7','30068475-47d6-491c-b209-e0f8ff5809cc','6d883a7d-72e8-4993-8217-e315666921b3','16932195-775b-498f-ac3e-a4693dc5a9c6']::uuid[]; pc public.ao_home_plan_cards; rv public.owner_reviews; f1 text; f2 text; f3 text; n int := 0;
BEGIN
  f1:=current_setting('resolve.ao_engine_item_update',true); f2:=current_setting('resolve.owner_release_batch',true); f3:=current_setting('resolve.owner_task_card_send',true);
  PERFORM set_config('resolve.ao_engine_item_update','on',true); PERFORM set_config('resolve.owner_release_batch','on',true); PERFORM set_config('resolve.owner_task_card_send','on',true);
  FOR pc IN SELECT x.* FROM public.ao_home_plan_cards x JOIN public.properties p ON p.id=x.property_id
    WHERE x.id = ANY(ids) AND x.expired_at IS NOT NULL AND x.owner_completed_at IS NULL AND NOT coalesce(p.is_demo,false) FOR UPDATE OF x
  LOOP
    SELECT * INTO rv FROM public.owner_reviews WHERE id=pc.owner_review_id AND status='closed'
      AND outcome='Owner opportunity expired, ARHA completed' AND archived_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ao-no-auto-close: review for card % not in captured state', pc.id; END IF;
    UPDATE public.ao_home_plan_cards SET expired_at=NULL, deadline_at=NULL, reminder_at=NULL, cutoff_at=NULL, reminder_sent_at=NULL WHERE id=pc.id;
    UPDATE public.owner_reviews SET status='awaiting_owner', closed_at=NULL, outcome=NULL, respond_by=NULL, updated_at=now() WHERE id=rv.id;
    INSERT INTO public.audit_log(actor_id, actor_label, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
    VALUES (NULL,'Admin approved data change','ao_card_reopened','owner_review',rv.id,rv.title,'Active Owner cards no longer close by themselves.',
      jsonb_build_object('planCardId',pc.id,'status',rv.status,'closedAt',rv.closed_at,'outcome',rv.outcome,'respondBy',rv.respond_by,'expiredAt',pc.expired_at,
        'deadlineAt',pc.deadline_at,'reminderAt',pc.reminder_at,'cutoffAt',pc.cutoff_at,'reminderSentAt',pc.reminder_sent_at),
      jsonb_build_object('status','awaiting_owner','ownerNoticeCreated',false));
    n := n + 1;
  END LOOP;
  IF n <> 12 THEN RAISE EXCEPTION 'ao-no-auto-close: expected 12 cards, found %', n; END IF;
  PERFORM set_config('resolve.ao_engine_item_update',coalesce(f1,''),true); PERFORM set_config('resolve.owner_release_batch',coalesce(f2,''),true); PERFORM set_config('resolve.owner_task_card_send',coalesce(f3,''),true);
END $reopen$;
