-- Help ticket #79: alerts and notes show the ticket number as 5262-1226 (running number, month and year made, Central time).

CREATE OR REPLACE FUNCTION public.ticket_display_ref(_ref integer, _created timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _ref IS NULL THEN NULL WHEN _created IS NULL THEN _ref::text
    ELSE _ref::text || '-' || to_char(_created AT TIME ZONE 'America/Chicago', 'MMYY') END
$$;

GRANT EXECUTE ON FUNCTION public.ticket_display_ref(integer, timestamptz) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.end_my_shift(_kind text, _at timestamp with time zone, _items jsonb, _nothing boolean, _demo boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_me uuid := auth.uid();
  v_at timestamptz := greatest(now(), least(coalesce(_at, now()), now() + interval '16 hours'));
  v_kind text := coalesce(_kind, 'end_of_shift');
  v_items jsonb := coalesce(_items, '[]'::jsonb);
  v_item jsonb;
  v_t public.tickets%ROWTYPE;
  v_ticket uuid;
  v_ref text;
  v_to uuid;
  v_role text;
  v_to_role text;
  v_team text;
  v_my_team text;
  v_done text;
  v_next text;
  v_due timestamptz;
  v_label text;
  v_handoff uuid;
  v_record uuid;
  v_ticket_ids uuid[] := '{}';
  v_handoff_ids uuid[] := '{}';
  v_pick record;
  v_coord text[] := ARRAY['ge_day', 'ge_evening', 'ge_parttime', 'po_day', 'po_evening'];
BEGIN
  IF v_me IS NULL OR NOT private.is_staff(v_me) THEN
    RAISE EXCEPTION 'Only the team can hand off work.';
  END IF;
  IF v_kind NOT IN ('end_of_shift', 'lunch') THEN
    RAISE EXCEPTION 'Unknown handoff.';
  END IF;
  IF jsonb_typeof(v_items) <> 'array' THEN
    RAISE EXCEPTION 'The list of tickets could not be read.';
  END IF;
  IF coalesce(_nothing, false) AND jsonb_array_length(v_items) > 0 THEN
    RAISE EXCEPTION 'Untick Nothing to hand off, or remove the tickets.';
  END IF;
  IF NOT coalesce(_nothing, false) AND jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'Choose who gets each ticket, or tick Nothing to hand off.';
  END IF;

  SELECT CASE WHEN fr.code LIKE 'ge\_%' THEN 'guest_experience' ELSE 'property_operations' END
    INTO v_my_team
    FROM public.functional_roles fr
   WHERE fr.active AND fr.code = ANY (v_coord) AND public.seat_holder_at(fr.code, now()) = v_me
   ORDER BY fr.sort_order
   LIMIT 1;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items) LOOP
    v_ticket := nullif(v_item->>'ticket_id', '')::uuid;
    IF v_ticket IS NULL THEN
      RAISE EXCEPTION 'A ticket is missing from the list.';
    END IF;
    IF v_ticket = ANY (v_ticket_ids) THEN
      RAISE EXCEPTION 'A ticket is in the list twice.';
    END IF;

    SELECT * INTO v_t FROM public.tickets WHERE id = v_ticket FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A ticket in the list could not be found.';
    END IF;
    v_ref := coalesce('#' || public.ticket_display_ref(v_t.ref, v_t.created_at), 'this ticket');
    IF v_t.archived_at IS NOT NULL OR v_t.status IN ('resolved', 'closed') THEN
      RAISE EXCEPTION 'Ticket % is no longer open. Refresh and try again.', v_ref;
    END IF;
    IF coalesce(v_t.is_demo, false) <> coalesce(_demo, false) THEN
      RAISE EXCEPTION 'Ticket % does not belong to this view.', v_ref;
    END IF;
    IF coalesce(v_t.current_action_owner, v_t.assigned_to, v_t.record_owner, v_t.accountable_owner) IS DISTINCT FROM v_me THEN
      RAISE EXCEPTION 'You no longer own ticket %. Refresh and try again.', v_ref;
    END IF;
    IF v_t.handoff_status = 'pending' THEN
      RAISE EXCEPTION 'Ticket % is already waiting for someone to accept it.', v_ref;
    END IF;
    IF coalesce(v_t.external_source, '') = 'notion' AND v_t.external_status IS DISTINCT FROM 'reopened_in_resolve' THEN
      RAISE EXCEPTION 'Ticket % is an imported ticket nobody has taken yet.', v_ref;
    END IF;

    v_done := btrim(coalesce(v_item->>'done', ''));
    v_next := btrim(coalesce(v_item->>'next_step', ''));
    v_due := nullif(v_item->>'due_at', '')::timestamptz;
    IF v_done = '' THEN RAISE EXCEPTION 'Write what is done so far on ticket %.', v_ref; END IF;
    IF v_next = '' THEN RAISE EXCEPTION 'Write the next step on ticket %.', v_ref; END IF;
    IF v_due IS NULL THEN RAISE EXCEPTION 'Choose when the next step on ticket % is due.', v_ref; END IF;
    IF length(v_done) > 2000 OR length(v_next) > 500 THEN
      RAISE EXCEPTION 'The note on ticket % is too long.', v_ref;
    END IF;

    v_team := CASE
      WHEN v_t.functional_role_code LIKE 'ge\_%' THEN 'guest_experience'
      WHEN v_t.functional_role_code LIKE 'po\_%' THEN 'property_operations'
      ELSE v_my_team END;

    -- Who gets it: a person, or a role that resolves to the person on shift in it.
    v_to := nullif(v_item->>'to_user', '')::uuid;
    v_role := nullif(v_item->>'to_role', '');
    v_to_role := NULL;
    IF v_to IS NULL AND v_role IS NOT NULL THEN
      IF v_role = 'coordinator' THEN
        IF v_team IS NOT NULL THEN
          SELECT * INTO v_pick FROM public.coordinator_for(v_team, v_at);
          IF v_pick.user_id IS NOT NULL AND v_pick.user_id <> v_me THEN
            v_to := v_pick.user_id; v_to_role := v_pick.role_code;
          END IF;
        END IF;
      ELSIF v_role = 'ops_supervisor' THEN
        v_to := public.seat_holder_at('ops_supervisor', v_at); v_to_role := 'ops_supervisor';
      ELSIF v_role = ANY (v_coord) THEN
        IF public.seat_eligible_now(v_role, v_at) AND public.staff_assignable(public.seat_holder_at(v_role, v_at))
           AND public.seat_holder_at(v_role, v_at) <> v_me THEN
          v_to := public.seat_holder_at(v_role, v_at); v_to_role := v_role;
        END IF;
      ELSE
        RAISE EXCEPTION 'Unknown role on ticket %.', v_ref;
      END IF;
      -- A role with nobody on shift goes to the Operations Supervisor (register T6).
      IF v_to IS NULL OR v_to = v_me THEN
        v_to := public.seat_holder_at('ops_supervisor', v_at); v_to_role := 'ops_supervisor';
      END IF;
    END IF;
    IF v_to IS NULL THEN
      RAISE EXCEPTION 'Choose who gets ticket %.', v_ref;
    END IF;
    IF v_to = v_me THEN
      RAISE EXCEPTION 'Choose someone else for ticket %.', v_ref;
    END IF;
    IF NOT private.is_staff(v_to) THEN
      RAISE EXCEPTION 'The person chosen for ticket % is not on the team.', v_ref;
    END IF;
    IF v_to_role IS NULL THEN
      SELECT fr.code INTO v_to_role FROM public.functional_roles fr
       WHERE fr.active AND fr.current_seat_holder = v_to ORDER BY fr.sort_order LIMIT 1;
      v_to_role := coalesce(v_to_role, v_t.functional_role_code);
    END IF;
    v_label := CASE
      WHEN v_to_role = ANY (v_coord) THEN 'the ' || public.coordinator_role_label(v_to_role)
      WHEN v_to_role = 'ops_supervisor' THEN 'the Operations Supervisor'
      ELSE 'a teammate' END;

    INSERT INTO public.handoffs(
      ticket_id, from_user, to_user, to_role_code, handoff_type, summary, priority,
      actions_completed, current_status, next_action, due_at, guest_comm_status, is_demo)
    VALUES (
      v_t.id, v_me, v_to, v_to_role, 'shift_coverage', coalesce(v_t.title, 'Ticket'), v_t.priority,
      v_done,
      CASE WHEN v_kind = 'lunch' THEN 'Handed off before lunch' ELSE 'Handed off at the end of a shift' END,
      v_next, v_due, 'not_required', coalesce(v_t.is_demo, false))
    RETURNING id INTO v_handoff;

    UPDATE public.tickets
       SET handoff_status = 'pending',
           pending_handoff_to = v_to,
           handoff_type = 'shift_coverage',
           handoff_note = coalesce(v_t.title, 'Ticket'),
           next_action = v_next
     WHERE id = v_t.id;

    INSERT INTO public.ticket_activity(ticket_id, author_id, kind, event_type, body, from_owner, to_owner, is_demo)
    VALUES (
      v_t.id, v_me, 'handoff', 'handoff_requested',
      CASE WHEN v_kind = 'lunch' THEN 'Before lunch: handed to ' ELSE 'End of shift: handed to ' END
        || v_label || ' to accept. Done so far: ' || v_done || ' Next step: ' || v_next || ', due '
        || to_char(v_due AT TIME ZONE 'America/Chicago', 'Mon FMDD, FMHH12:MI AM')
        || '. It moves only when accepted; until then the sender still owns it.',
      v_me, v_to, coalesce(v_t.is_demo, false));

    v_ticket_ids := v_ticket_ids || v_t.id;
    v_handoff_ids := v_handoff_ids || v_handoff;
  END LOOP;

  INSERT INTO public.shift_end_records(user_id, kind, nothing_to_hand_off, ticket_ids, handoff_ids, is_demo)
  VALUES (v_me, v_kind, coalesce(_nothing, false), v_ticket_ids, v_handoff_ids, coalesce(_demo, false))
  RETURNING id INTO v_record;

  RETURN jsonb_build_object('record_id', v_record, 'handoffs', coalesce(array_length(v_handoff_ids, 1), 0));
END
$function$;

CREATE OR REPLACE FUNCTION public.log_feedback_linked_work()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.linked_feedback_id IS NOT NULL THEN
    INSERT INTO guest_feedback_events (feedback_id, kind, detail, actor_id)
    VALUES (NEW.linked_feedback_id, 'operational_follow_up_created', '#' || public.ticket_display_ref(NEW.ref, NEW.created_at) || ' ' || NEW.title, auth.uid());
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.notify_ticket_events()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _link text := '/tickets/' || NEW.id::text;
  _ref text := coalesce('#' || public.ticket_display_ref(NEW.ref, NEW.created_at) || ' ', '');
  _reassigned boolean := TG_OP = 'UPDATE' AND OLD.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to;
BEGIN
  IF NEW.assigned_to IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
    PERFORM public.notify_staff(
      NEW.assigned_to,
      CASE WHEN _reassigned THEN 'ticket_reassigned' ELSE 'ticket_assigned' END,
      CASE WHEN _reassigned THEN 'Reassigned to you: ' ELSE '' END || _ref || NEW.title,
      CASE WHEN _reassigned
        THEN 'This ticket was reassigned to you. Open it to see the next action.'
        ELSE 'This ticket is now yours. Open it to see the next action.' END,
      'ticket', NEW.id, _link,
      CASE WHEN NEW.priority = 'p1' THEN 'urgent' ELSE 'normal' END,
      auth.uid(), true, NEW.is_demo
    );
  END IF;

  IF TG_OP = 'UPDATE'
     AND coalesce(NEW.reopen_count, 0) > coalesce(OLD.reopen_count, 0) THEN
    PERFORM public.notify_staff(
      NEW.assigned_to,
      'ticket_reopened',
      'Reopened: ' || _ref || NEW.title,
      'This ticket was reopened and needs another pass.',
      'ticket', NEW.id, _link, 'urgent', auth.uid(), true, NEW.is_demo
    );
    IF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to THEN
      PERFORM public.notify_staff(
        OLD.assigned_to,
        'ticket_reopened',
        'Reopened: ' || _ref || NEW.title,
        'A ticket you previously owned was reopened.',
        'ticket', NEW.id, _link, 'normal', auth.uid(), true, NEW.is_demo
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_ticket_flow_events()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _link text := '/tickets/' || NEW.id::text;
  _ref text := coalesce('#' || public.ticket_display_ref(NEW.ref, NEW.created_at) || ' ', '');
  _supervisor uuid;
BEGIN
  IF TG_OP <> 'UPDATE' OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Back from waiting fires at the return time the person set (run_ticket_timed_alerts), not here.

  IF NEW.status = 'resolved' AND OLD.status <> 'resolved' THEN
    _supervisor := public.seat_holder_at('ops_supervisor', now());
    IF _supervisor IS NOT NULL THEN
      PERFORM public.notify_staff(
        _supervisor, 'closure_qa',
        'Closure QA: ' || _ref || NEW.title,
        'This ticket is resolved and waiting on closure QA before it can be closed.',
        'ticket', NEW.id, _link, 'normal', auth.uid(), true, NEW.is_demo
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.notify_ticket_note()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
DECLARE
  _t record;
  _ref text;
  _link text;
  _excerpt text;
  _who uuid;
  _mentioned uuid[];
BEGIN
  IF NEW.author_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT id, ref, created_at, title, is_demo, assigned_to, current_action_owner, record_owner,
         accountable_owner, created_by, pending_handoff_to
    INTO _t
    FROM public.tickets WHERE id = NEW.ticket_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  _ref := coalesce('#' || public.ticket_display_ref(_t.ref, _t.created_at) || ' ', '');
  _link := '/tickets/' || _t.id::text;
  _excerpt := left(regexp_replace(btrim(coalesce(NEW.body, '')), '\s+', ' ', 'g'), 280);

  SELECT coalesce(array_agg(DISTINCT m), '{}'::uuid[]) INTO _mentioned
    FROM unnest(coalesce(NEW.mentions, '{}'::uuid[])) m
   WHERE m IS NOT NULL AND m <> NEW.author_id AND private.is_staff(m);

  FOREACH _who IN ARRAY _mentioned LOOP
    PERFORM public.notify_staff(
      _who, 'note_mention',
      'You were mentioned: ' || _ref || coalesce(_t.title, 'Ticket'),
      _excerpt, 'ticket', _t.id, _link, 'normal', NEW.author_id, true, coalesce(_t.is_demo, false));
  END LOOP;

  FOR _who IN
    SELECT DISTINCT x
      FROM unnest(ARRAY[_t.assigned_to, _t.current_action_owner, _t.record_owner,
                        _t.accountable_owner, _t.created_by, _t.pending_handoff_to]) x
     WHERE x IS NOT NULL AND x <> NEW.author_id AND NOT (x = ANY(_mentioned)) AND private.is_staff(x)
  LOOP
    PERFORM public.notify_staff(
      _who, 'ticket_note',
      'New note: ' || _ref || coalesce(_t.title, 'Ticket'),
      _excerpt, 'ticket', _t.id, _link, 'normal', NEW.author_id, true, coalesce(_t.is_demo, false));
  END LOOP;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_work_escalate(_ticket_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _t record;
  _id uuid;
  _supervisor uuid;
BEGIN
  IF NOT private.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Only Resolve staff can escalate a ticket.';
  END IF;
  SELECT id, ref, created_at, title, property_id, is_demo, created_by, archived_at
    INTO _t FROM public.tickets WHERE id = _ticket_id FOR UPDATE;
  IF NOT FOUND OR _t.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'That ticket could not be found.';
  END IF;
  IF _t.created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the person who recorded this ticket can escalate it here.';
  END IF;

  SELECT e.id INTO _id FROM public.escalations e
  WHERE e.ticket_id = _ticket_id AND e.status = 'open'
  ORDER BY e.created_at DESC LIMIT 1;
  IF _id IS NOT NULL THEN
    RETURN _id;
  END IF;

  INSERT INTO public.escalations (
    ticket_id, property_id, escalated_by, escalated_to_role, reason, help_needed, urgency, is_demo
  ) VALUES (
    _ticket_id, _t.property_id, auth.uid(), 'supervisor',
    'This could be an insurance claim. Escalated before taking action.',
    'Decide what happens next. The team waits for your answer before acting.',
    'critical', _t.is_demo
  ) RETURNING id INTO _id;

  UPDATE public.tickets
  SET escalation_level = CASE WHEN escalation_level = 'none' THEN 'supervisor' ELSE escalation_level END,
      escalated_at = coalesce(escalated_at, now())
  WHERE id = _ticket_id;

  INSERT INTO public.ticket_activity (ticket_id, author_id, kind, event_type, internal, body)
  VALUES (_ticket_id, auth.uid(), 'status', 'escalated', false,
    'Escalated to the Operations Supervisor: this could be an insurance claim. Ownership is unchanged.');

  _supervisor := public.seat_holder_at('ops_supervisor', now());
  PERFORM public.notify_staff(
    _supervisor, 'ticket_escalated',
    'Escalated: #' || public.ticket_display_ref(_t.ref, _t.created_at) || ' ' || _t.title,
    'This could be an insurance claim. The team is waiting for your answer before acting.',
    'ticket', _ticket_id, '/tickets/' || _ticket_id::text, 'high', auth.uid(), true, _t.is_demo
  );

  RETURN _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.run_ticket_timed_alerts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _cfg jsonb := coalesce((SELECT value FROM public.app_settings WHERE key = 'team_queue_timing'), '{}'::jsonb);
  _sup_min int := 10;
  _dir_min int := 15;
  _handoff_min int := 15;
  _t record;
  _to uuid;
  _log uuid;
  _ref text;
  _sent integer := 0;
BEGIN
  BEGIN
    _sup_min := coalesce(nullif(_cfg->>'supervisor_minutes', '')::int, 10);
    _dir_min := coalesce(nullif(_cfg->>'director_minutes', '')::int, 15);
  EXCEPTION WHEN others THEN
    _sup_min := 10; _dir_min := 15;
  END;
  BEGIN
    _handoff_min := coalesce(nullif(_cfg->>'handoff_minutes', '')::int, 15);
  EXCEPTION WHEN others THEN
    _handoff_min := 15;
  END;

  -- a. Right now tickets nobody has taken.
  FOR _t IN
    SELECT id, ref, created_at, title, unowned_since
      FROM public.tickets
     WHERE priority = 'p1'
       AND assigned_to IS NULL
       AND archived_at IS NULL
       AND unowned_since IS NOT NULL
       AND NOT coalesce(is_demo, false)
       AND status IN ('open','dispatched','in_progress','awaiting_guest')
       AND NOT (coalesce(external_source, '') = 'notion' AND external_status IS DISTINCT FROM 'reopened_in_resolve')
       AND unowned_since <= now() - make_interval(mins => _sup_min)
  LOOP
    _ref := coalesce('#' || public.ticket_display_ref(_t.ref, _t.created_at) || ' ', '');

    _to := public.seat_holder_at('ops_supervisor', now());
    IF _to IS NOT NULL THEN
      _log := NULL;
      INSERT INTO public.ticket_timed_alerts(ticket_id, kind, episode_at, recipient)
      VALUES (_t.id, 'team_queue_supervisor', _t.unowned_since, _to)
      ON CONFLICT ON CONSTRAINT ticket_timed_alerts_once DO NOTHING
      RETURNING id INTO _log;
      IF _log IS NOT NULL THEN
        UPDATE public.ticket_timed_alerts SET notification_id = public.notify_staff(
          _to, 'team_queue_supervisor',
          'Nobody has taken this: ' || _ref || coalesce(_t.title, 'Ticket'),
          'A Right now ticket has waited ' || _sup_min || ' minutes in the Team Queue with no owner. Give it to someone on shift or take it.',
          'ticket', _t.id, '/tickets/' || _t.id::text, 'urgent', NULL, true, false)
        WHERE id = _log;
        _sent := _sent + 1;
      END IF;
    END IF;

    IF _t.unowned_since <= now() - make_interval(mins => _dir_min) THEN
      _to := public.seat_holder_at('director_ops', now());
      IF _to IS NOT NULL THEN
        _log := NULL;
        INSERT INTO public.ticket_timed_alerts(ticket_id, kind, episode_at, recipient)
        VALUES (_t.id, 'team_queue_director', _t.unowned_since, _to)
        ON CONFLICT ON CONSTRAINT ticket_timed_alerts_once DO NOTHING
        RETURNING id INTO _log;
        IF _log IS NOT NULL THEN
          UPDATE public.ticket_timed_alerts SET notification_id = public.notify_staff(
            _to, 'team_queue_director',
            'Still nobody on it: ' || _ref || coalesce(_t.title, 'Ticket'),
            'A Right now ticket has waited ' || _dir_min || ' minutes in the Team Queue with no owner. The Operations Supervisor was alerted at ' || _sup_min || ' minutes.',
            'ticket', _t.id, '/tickets/' || _t.id::text, 'urgent', NULL, true, false)
          WHERE id = _log;
          _sent := _sent + 1;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- b. Waiting tickets whose return time has come.
  FOR _t IN
    SELECT id, ref, created_at, title, next_review_at, coalesce(assigned_to, current_action_owner) AS owner, coalesce(is_demo, false) AS is_demo
      FROM public.tickets
     WHERE status = 'waiting'
       AND archived_at IS NULL
       AND next_review_at IS NOT NULL
       AND next_review_at <= now()
       AND coalesce(assigned_to, current_action_owner) IS NOT NULL
       AND NOT (coalesce(external_source, '') = 'notion' AND external_status IS DISTINCT FROM 'reopened_in_resolve')
  LOOP
    _log := NULL;
    INSERT INTO public.ticket_timed_alerts(ticket_id, kind, episode_at, recipient)
    VALUES (_t.id, 'waiting_return', _t.next_review_at, _t.owner)
    ON CONFLICT ON CONSTRAINT ticket_timed_alerts_once DO NOTHING
    RETURNING id INTO _log;
    IF _log IS NOT NULL THEN
      UPDATE public.ticket_timed_alerts SET notification_id = public.notify_staff(
        _t.owner, 'waiting_returned',
        'Back from waiting: ' || coalesce('#' || public.ticket_display_ref(_t.ref, _t.created_at) || ' ', '') || coalesce(_t.title, 'Ticket'),
        'The return time you set has come. Pick it up again.',
        'ticket', _t.id, '/tickets/' || _t.id::text, 'normal', NULL, true, _t.is_demo)
      WHERE id = _log;
      _sent := _sent + 1;
    END IF;
  END LOOP;

  -- c. Right now handoffs nobody has accepted (register T6): the receiver and the
  --    Operations Supervisor, once each, after _handoff_min minutes. A handoff to a
  --    role with no person still reaches the Supervisor.
  FOR _t IN
    SELECT h.id AS handoff_id, h.ticket_id, h.to_user, h.created_at, t.ref, t.created_at AS ticket_created_at, t.title,
           coalesce(h.is_demo, false) AS is_demo
      FROM public.handoffs h
      JOIN public.tickets t ON t.id = h.ticket_id
     WHERE h.status = 'pending'
       AND h.priority = 'p1'
       AND h.created_at <= now() - make_interval(mins => _handoff_min)
       AND t.archived_at IS NULL
       AND t.status NOT IN ('resolved', 'closed')
  LOOP
    _ref := coalesce('#' || public.ticket_display_ref(_t.ref, _t.ticket_created_at) || ' ', '');

    IF _t.to_user IS NOT NULL THEN
      _log := NULL;
      INSERT INTO public.ticket_timed_alerts(ticket_id, kind, episode_at, recipient)
      VALUES (_t.ticket_id, 'handoff_receiver', _t.created_at, _t.to_user)
      ON CONFLICT ON CONSTRAINT ticket_timed_alerts_once DO NOTHING
      RETURNING id INTO _log;
      IF _log IS NOT NULL THEN
        UPDATE public.ticket_timed_alerts SET notification_id = public.notify_staff(
          _t.to_user, 'handoff_unaccepted',
          'Still waiting for you: ' || _ref || coalesce(_t.title, 'Ticket'),
          'A Right now handoff has waited ' || _handoff_min || ' minutes. Accept it or decline it with a reason now.',
          'handoff', _t.handoff_id, '/tickets/' || _t.ticket_id::text, 'urgent', NULL, true, _t.is_demo)
        WHERE id = _log;
        _sent := _sent + 1;
      END IF;
    END IF;

    _to := public.seat_holder_at('ops_supervisor', now());
    IF _to IS NOT NULL AND _to IS DISTINCT FROM _t.to_user THEN
      _log := NULL;
      INSERT INTO public.ticket_timed_alerts(ticket_id, kind, episode_at, recipient)
      VALUES (_t.ticket_id, 'handoff_supervisor', _t.created_at, _to)
      ON CONFLICT ON CONSTRAINT ticket_timed_alerts_once DO NOTHING
      RETURNING id INTO _log;
      IF _log IS NOT NULL THEN
        UPDATE public.ticket_timed_alerts SET notification_id = public.notify_staff(
          _to, 'handoff_unaccepted_supervisor',
          'Handoff not accepted: ' || _ref || coalesce(_t.title, 'Ticket'),
          'A Right now handoff has waited ' || _handoff_min || ' minutes and nobody has accepted it. Make sure someone has it.',
          'handoff', _t.handoff_id, '/tickets/' || _t.ticket_id::text, 'urgent', NULL, true, _t.is_demo)
        WHERE id = _log;
        _sent := _sent + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN _sent;
END;
$function$;
