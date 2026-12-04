CREATE OR REPLACE FUNCTION public.notify_owner_of_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prog record; k text; t text; b text; urgent boolean;
BEGIN
 IF NEW.property_id IS NULL OR coalesce(NEW.is_demo,false) THEN RETURN NEW; END IF;
 urgent := lower(coalesce(NEW.priority,''))='p1';
 IF TG_OP='INSERT' THEN
   -- Dec 4: an ordinary new ticket no longer emails; the card says we are working on it.
   IF NOT urgent THEN RETURN NEW; END IF;
   k := 'ticket_p1';
 -- Dec 4: closing no longer emails; the one email goes out when staff approve the update.
 ELSIF urgent AND lower(coalesce(OLD.priority,''))<>'p1' THEN
   k := 'ticket_p1';
 ELSE RETURN NEW;
 END IF;
 t := CASE k WHEN 'ticket_p1' THEN 'Urgent property work update'
   WHEN 'ticket_resolved' THEN 'Property work marked resolved' ELSE 'Property work update' END;
 b := 'Open your owner portal to review the recorded property work and whether an owner response is required.';
 FOR prog IN
   SELECT p.id,p.owner_user_id,p.notify_email,p.notify_sms_p1
   FROM public.owner_programs p
   JOIN public.properties h ON h.id=NEW.property_id AND h.owner_record_id=p.owner_record_id
   JOIN public.property_owners o ON o.id=p.owner_record_id AND o.active
   WHERE p.owner_record_id IS NOT NULL AND p.status IN ('pending','active')
     AND p.archived_at IS NULL AND NOT p.is_demo AND NOT h.is_demo
     AND EXISTS(SELECT 1 FROM public.owner_program_properties e
       WHERE e.program_id=p.id AND e.property_id=h.id AND e.inclusion_status='included')
 LOOP
   INSERT INTO public.owner_notifications(program_id,owner_user_id,ticket_id,kind,priority,title,body,action_path,email_status,sms_status)
   VALUES(prog.id,prog.owner_user_id,NEW.id,k,
     CASE WHEN NEW.priority IN ('p1','p2','p3') THEN NEW.priority ELSE 'p3' END,
     t,b,'/owner',CASE WHEN prog.notify_email THEN 'pending' ELSE 'skipped' END,
     CASE WHEN urgent AND prog.notify_sms_p1 THEN 'pending' ELSE 'skipped' END);
 END LOOP;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.save_ticket_owner_update(_ticket_id uuid, _actor_id uuid, _expected_ticket_updated_at timestamp with time zone, _expected_revision integer, _expected_owner_id uuid, _issue text, _work_performed text, _outcome text, _reviewed boolean, _owner_request_type text, _owner_request_why text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE t public.tickets; h public.properties; current_revision integer; result uuid; prog record;
BEGIN
 IF NOT coalesce(public.is_internal_staff(_actor_id),false) THEN RAISE EXCEPTION 'Only staff may review owner updates.'; END IF;
 IF _reviewed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Review the update for owner visibility before saving.'; END IF;
 IF _issue IS NULL OR length(trim(_issue)) NOT BETWEEN 10 AND 2000 OR _work_performed IS NULL OR length(trim(_work_performed)) NOT BETWEEN 10 AND 3000 OR _outcome IS NULL OR length(_outcome)>2000 THEN RAISE EXCEPTION 'Provide an issue and work summary within the allowed lengths.'; END IF;
 IF _owner_request_type IS NULL OR _owner_request_type NOT IN ('review_comment','review_decide','provide_information','attend_respond','action_payment','information_only','research_recommend')
  OR _owner_request_why IS NULL OR length(trim(_owner_request_why)) NOT BETWEEN 10 AND 1000 THEN
  RAISE EXCEPTION 'Choose the owner request and explain why it is needed. Financial approval is determined separately.';
 END IF;
 SELECT * INTO t FROM public.tickets WHERE id=_ticket_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR t.updated_at IS DISTINCT FROM _expected_ticket_updated_at THEN RAISE EXCEPTION 'The Ticket changed. Review it before saving the owner update.'; END IF;
 SELECT * INTO h FROM public.properties WHERE id=t.property_id FOR SHARE NOWAIT;
 IF NOT FOUND OR h.owner_record_id IS NULL OR h.owner_record_id IS DISTINCT FROM _expected_owner_id OR h.is_demo IS DISTINCT FROM t.is_demo OR h.archived_at IS NOT NULL THEN RAISE EXCEPTION 'The Ticket needs a current canonical Owner and Property.'; END IF;
 PERFORM 1 FROM public.property_owners WHERE id=h.owner_record_id AND active FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'The canonical Owner is inactive.'; END IF;
 SELECT coalesce(max(revision),0) INTO current_revision FROM public.ticket_owner_updates WHERE ticket_id=t.id;
 IF _expected_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'Another owner update was saved. Review it before saving yours.'; END IF;
 INSERT INTO public.ticket_owner_updates(ticket_id,property_id,owner_record_id,revision,issue,work_performed,outcome,reviewed_by,source_updated_at,is_demo,owner_request_type,owner_request_why)
 VALUES(t.id,h.id,h.owner_record_id,current_revision+1,trim(_issue),trim(_work_performed),trim(_outcome),_actor_id,t.updated_at,t.is_demo,_owner_request_type,trim(_owner_request_why)) RETURNING id INTO result;
 -- Dec 4: the first approved update sends the homeowner one "ready to review" alert.
 IF current_revision=0 AND NOT coalesce(t.is_demo,false) THEN
   FOR prog IN
     SELECT p.id,p.owner_user_id,p.notify_email
     FROM public.owner_programs p
     JOIN public.property_owners o ON o.id=p.owner_record_id AND o.active
     WHERE p.owner_record_id=h.owner_record_id AND p.status IN ('pending','active')
       AND p.archived_at IS NULL AND NOT p.is_demo
       AND EXISTS(SELECT 1 FROM public.owner_program_properties e
         WHERE e.program_id=p.id AND e.property_id=h.id AND e.inclusion_status='included')
   LOOP
     INSERT INTO public.owner_notifications(program_id,owner_user_id,ticket_id,kind,priority,title,body,action_path,email_status,sms_status)
     VALUES(prog.id,prog.owner_user_id,t.id,'ticket_update_ready','p3','Your property work update is ready',
       'We finished work at your home. Open your owner portal to see what happened, what we did and how it turned out.',
       '/owner',CASE WHEN prog.notify_email THEN 'pending' ELSE 'skipped' END,'skipped');
   END LOOP;
 END IF;
 RETURN result;
EXCEPTION WHEN lock_not_available THEN
 RAISE EXCEPTION 'The Ticket or owner update is being changed. Review current information and try again.';
END $function$;
