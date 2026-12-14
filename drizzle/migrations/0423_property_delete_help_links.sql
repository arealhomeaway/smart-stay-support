-- Apply only on: Approved: apply property-delete-help-links
-- Keep Help tickets and their history when a checked Onboarding home is deleted.
DO $$
BEGIN
 IF md5(pg_get_functiondef('public.check_onboarding_property_delete(uuid)'::regprocedure)) IS DISTINCT FROM 'd9a9c9c55b7448a326c738e72910fbce' THEN
  RAISE EXCEPTION 'The property deletion check changed since preflight. Nothing applied.';
 END IF;
 IF md5(pg_get_functiondef('public.delete_onboarding_property(uuid,text,text)'::regprocedure)) IS DISTINCT FROM 'fb3592d23d74ac31b78cd64313a85090' THEN
  RAISE EXCEPTION 'The property deletion action changed since preflight. Nothing applied.';
 END IF;
 IF to_regclass('public.help_tickets') IS NULL OR to_regclass('public.help_ticket_events') IS NULL THEN
  RAISE EXCEPTION 'Help ticket storage is unavailable. Nothing applied.';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.check_onboarding_property_delete(_property_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p public.properties; reasons text[]:='{}'; n bigint; tab text; label text; scope jsonb; fk record; ids jsonb;
BEGIN
 IF NOT public.can_delete_onboarding_property() THEN RAISE EXCEPTION 'Only Admin and the Directors can delete an onboarding home.' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.properties WHERE id=_property_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'This home could not be found.'; END IF;
 IF p.lifecycle_status IS DISTINCT FROM 'onboarding' OR p.handoff_accepted_at IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.onboarding_projects j WHERE j.property_id=p.id AND (j.handoff_state IN ('ready','ready_for_ops','handoff_requested','accepted','ops_accepted') OR j.ops_accepted_at IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.property_handoffs h WHERE h.property_id=p.id AND h.status NOT IN ('draft','corrections')) THEN
  reasons:=array_append(reasons,'The home is no longer in Onboarding.');
 END IF;
 IF nullif(btrim(p.ownerrez_property_id),'') IS NOT NULL THEN reasons:=array_append(reasons,'An OwnerRez ID is on file.'); END IF;
 IF EXISTS(SELECT 1 FROM public.tickets WHERE property_id=p.id) THEN reasons:=array_append(reasons,'Operations tickets are on file.'); END IF;
 IF EXISTS(SELECT 1 FROM public.owner_time_entry_properties WHERE property_id=p.id)
 OR EXISTS(SELECT 1 FROM public.owner_time_entries e WHERE e.review_id IN (SELECT id FROM public.owner_reviews WHERE property_id=p.id OR onboarding_task_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id)))
 OR EXISTS(SELECT 1 FROM public.owner_time_entries e JOIN public.owner_programs op ON op.id=e.program_id WHERE (op.property_id=p.id OR EXISTS(SELECT 1 FROM public.owner_program_properties pp WHERE pp.program_id=op.id AND pp.property_id=p.id)) AND NOT EXISTS(SELECT 1 FROM public.owner_time_entry_properties ep WHERE ep.entry_id=e.id)) THEN
  reasons:=array_append(reasons,'Homeowner hours are on file.');
 END IF;
 IF EXISTS(SELECT 1 FROM public.owner_reviews r WHERE (r.property_id=p.id OR r.onboarding_task_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id) OR EXISTS(SELECT 1 FROM public.owner_review_properties rp WHERE rp.review_id=r.id AND rp.property_id=p.id)) AND (r.responded_at IS NOT NULL OR r.owner_decision IS NOT NULL OR r.owner_response IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.approvals a WHERE (a.property_id=p.id OR a.entity_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id)) AND (a.decided_at IS NOT NULL OR a.responded_at IS NOT NULL OR a.status IN ('approved','rejected','declined')))
 OR EXISTS(SELECT 1 FROM public.work_items w WHERE w.property_id=p.id AND (w.responded_at IS NOT NULL OR (to_jsonb(w)->'owner_response' IS NOT NULL AND to_jsonb(w)->'owner_response' NOT IN ('null'::jsonb,'[]'::jsonb,'{}'::jsonb,'""'::jsonb))))
 OR EXISTS(SELECT 1 FROM public.owner_request_messages m WHERE (m.property_id=p.id OR m.task_id IN (SELECT id FROM public.onboarding_tasks WHERE property_id=p.id) OR m.review_id IN (SELECT id FROM public.owner_reviews WHERE property_id=p.id)) AND m.author_type='owner') THEN
  reasons:=array_append(reasons,'Homeowner decisions or answers are on file.');
 END IF;
 FOREACH tab IN ARRAY ARRAY['expenses','financial_requests','onboarding_budgets','onboarding_budget_lines','utility_costs','statement_reconciliations','claims','guest_recovery','expense_recoveries','property_financial_statements'] LOOP
  IF to_regclass('public.'||tab) IS NULL THEN CONTINUE; END IF;
  EXECUTE format('SELECT count(*) FROM public.%I t WHERE to_jsonb(t)->>''property_id''=$1::text OR to_jsonb(t)->>''project_id'' IN (SELECT id::text FROM public.onboarding_projects WHERE property_id=$1) OR to_jsonb(t)->>''task_id'' IN (SELECT id::text FROM public.onboarding_tasks WHERE property_id=$1) OR to_jsonb(t)->>''approval_id'' IN (SELECT id::text FROM public.approvals WHERE property_id=$1)',tab) INTO n USING p.id;
  IF n>0 THEN reasons:=array_append(reasons,'Finance records are on file.'); EXIT; END IF;
 END LOOP;
 scope:=public.property_delete_scope(p.id);
 -- External file bytes cannot be deleted atomically with PostgreSQL rows. Never half-delete them.
 IF EXISTS(SELECT 1 FROM public.documents d WHERE d.ctid::text IN (SELECT jsonb_array_elements_text(scope->'documents')) AND (nullif(d.storage_path,'') IS NOT NULL OR nullif(d.external_url,'') IS NOT NULL)) THEN
  reasons:=array_append(reasons,'Stored files need a reviewed removal plan.');
 END IF;
 -- Protect records outside the permitted removal families, including shared-home rows and history.
 FOREACH tab IN ARRAY public.property_delete_tables() LOOP
  IF tab='properties' OR to_regclass('public.'||tab) IS NULL THEN CONTINUE; END IF;
  EXECUTE format('SELECT count(*) FROM public.%I t WHERE t.ctid::text IN (SELECT jsonb_array_elements_text($1)) AND to_jsonb(t)->>''property_id'' IS NOT NULL AND to_jsonb(t)->>''property_id''<>$2::text',tab) INTO n USING scope->tab,p.id;
  IF n>0 THEN reasons:=array_append(reasons,'Records shared with another home are on file.'); EXIT; END IF;
 END LOOP;
 FOR fk IN SELECT c.conrelid::regclass as child,c.confrelid::regclass as parent,ch.relname as childname,pa.relname as parentname,ca.attname as childcol,ra.attname as parentcol
 FROM pg_constraint c JOIN pg_class ch ON ch.oid=c.conrelid JOIN pg_class pa ON pa.oid=c.confrelid JOIN pg_namespace ns ON ns.oid=ch.relnamespace
 JOIN pg_attribute ca ON ca.attrelid=c.conrelid AND ca.attnum=c.conkey[1] JOIN pg_attribute ra ON ra.attrelid=c.confrelid AND ra.attnum=c.confkey[1]
 WHERE c.contype='f' AND ns.nspname='public' AND pa.relname=ANY(public.property_delete_tables()) AND NOT(ch.relname=ANY(public.property_delete_tables())) AND ch.relname<>'help_tickets' LOOP
  EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON ch.%I=pa.%I WHERE pa.ctid::text IN (SELECT jsonb_array_elements_text($1))',fk.child,fk.parent,fk.childcol,fk.parentcol) INTO n USING scope->fk.parentname;
  IF n>0 THEN reasons:=array_append(reasons,'Other linked records must be kept.'); EXIT; END IF;
 END LOOP;
 -- Help tickets are retained and unlinked by the canonical delete action, never deleted with the home.
 FOR tab IN SELECT DISTINCT c.table_name FROM information_schema.columns c JOIN pg_class t ON t.relname=c.table_name JOIN pg_namespace ns ON ns.oid=t.relnamespace WHERE c.table_schema='public' AND c.column_name='property_id' AND ns.nspname='public' AND t.relkind='r' AND NOT(c.table_name=ANY(public.property_delete_tables())) AND c.table_name<>'help_tickets' LOOP
  EXECUTE format('SELECT count(*) FROM public.%I WHERE property_id=$1',tab) INTO n USING p.id;
  IF n>0 AND NOT('Other linked records must be kept.'=ANY(reasons)) THEN reasons:=array_append(reasons,'Other linked records must be kept.'); END IF;
 END LOOP;
 label:=concat_ws(', ',nullif(btrim(p.address_line1),''),nullif(btrim(p.unit),''),nullif(btrim(p.city),''),nullif(concat_ws(' ',p.state,p.postal_code),''));
 IF nullif(btrim(p.address_line1),'') IS NULL THEN reasons:=array_append(reasons,'The home needs an address before deletion.'); END IF;
 RETURN jsonb_build_object('allowed',cardinality(reasons)=0,'address',label,'reasons',to_jsonb(reasons),'counts',(SELECT jsonb_object_agg(key,jsonb_array_length(value)) FROM jsonb_each(scope)));
END $$;
REVOKE ALL ON FUNCTION public.check_onboarding_property_delete(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.check_onboarding_property_delete(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_onboarding_property(_property_id uuid,_address text,_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE checked jsonb; scope jsonb; tab text; ids jsonb; removed bigint; counts jsonb:='{}'; remaining jsonb; progressed boolean; actor text; audit_id uuid:=gen_random_uuid(); help_ids uuid[]; help_count integer;
BEGIN
 IF NOT public.can_delete_onboarding_property() THEN RAISE EXCEPTION 'Only Admin and the Directors can delete an onboarding home.' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Write a reason for deleting this home.'; END IF;
 -- Freeze the predicate sources and descendants during this short, rare transaction.
 -- Sorted locks avoid different delete calls acquiring these relations in opposite orders.
 FOR tab IN SELECT relname FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relkind='r' AND (relname=ANY(public.property_delete_tables()) OR relname IN ('help_tickets','tickets','owner_time_entries','owner_time_entry_properties','owner_programs','owner_program_properties','expenses','financial_requests','onboarding_budgets','onboarding_budget_lines','utility_costs','statement_reconciliations','claims','guest_recovery','expense_recoveries','property_financial_statements')) ORDER BY relname LOOP
  EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE',tab);
 END LOOP;
 PERFORM 1 FROM public.properties WHERE id=_property_id FOR UPDATE;
 checked:=public.check_onboarding_property_delete(_property_id);
 IF NOT (checked->>'allowed')::boolean THEN RAISE EXCEPTION '% Use Offboard instead.',(SELECT string_agg(value,' ') FROM jsonb_array_elements_text(checked->'reasons')); END IF;
 IF btrim(_address) IS DISTINCT FROM checked->>'address' THEN RAISE EXCEPTION 'Type the home address exactly to confirm.'; END IF;
 SELECT coalesce(full_name,'Admin or Director') INTO actor FROM public.profiles WHERE id=auth.uid();
 -- Preserve every Help ticket, its status and all prior history. Only its obsolete home link changes.
 SELECT coalesce(array_agg(id),'{}'::uuid[]),count(*) INTO help_ids,help_count FROM public.help_tickets WHERE property_id=_property_id;
 IF help_count>0 THEN
  UPDATE public.help_tickets SET property_id=NULL WHERE id=ANY(help_ids);
  INSERT INTO public.help_ticket_events(ticket_id,kind,author_id,author_name,body)
  SELECT id,'note',auth.uid(),coalesce(actor,'Admin or Director'),format('Linked home %s was removed. This Help ticket and all its history are retained.',checked->>'address')
  FROM public.help_tickets WHERE id=ANY(help_ids);
 END IF;
 scope:=public.property_delete_scope(_property_id); remaining:=scope;
 counts:=(SELECT jsonb_object_agg(key,jsonb_array_length(value)) FROM jsonb_each(scope));
 PERFORM set_config('resolve.property_delete_id',_property_id::text,true);
 -- FK failures are retried only after a child family was removed; the enclosing RPC is atomic.
 LOOP
  -- Row positions change when a trigger updates a row, so re-read the scope on every pass.
  progressed:=false; remaining:=public.property_delete_scope(_property_id);
  EXIT WHEN NOT EXISTS(SELECT 1 FROM jsonb_each(remaining) WHERE jsonb_array_length(value)>0);
  FOR tab,ids IN SELECT key,value FROM jsonb_each(remaining) WHERE jsonb_array_length(value)>0 ORDER BY CASE WHEN key='properties' THEN 1 ELSE 0 END,key LOOP
   BEGIN
    EXECUTE format('DELETE FROM public.%I WHERE ctid::text IN (SELECT jsonb_array_elements_text($1))',tab) USING ids;
    GET DIAGNOSTICS removed=ROW_COUNT;
    IF removed>0 THEN progressed:=true; END IF;
   EXCEPTION WHEN foreign_key_violation THEN NULL;
   END;
  END LOOP;
  IF NOT progressed THEN RAISE EXCEPTION 'Linked records prevented deletion. Nothing was removed. Use Offboard instead.'; END IF;
 END LOOP;
 PERFORM set_config('resolve.property_delete_id','',true);
 INSERT INTO public.audit_log(id,actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
 VALUES(audit_id,auth.uid(),coalesce(actor,'Admin or Director'),'property.deleted','property',_property_id,checked->>'address',btrim(_reason),jsonb_build_object('address',checked->>'address'),jsonb_build_object('removed',counts,'total',(SELECT sum(value::text::bigint) FROM jsonb_each(counts)),'helpTicketsPreserved',help_count));
 RETURN jsonb_build_object('auditId',audit_id,'removed',counts,'helpTicketsPreserved',help_count);
END $$;
REVOKE ALL ON FUNCTION public.delete_onboarding_property(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delete_onboarding_property(uuid,text,text) TO authenticated;

INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
VALUES(auth.uid(),'Admin','property_delete_help_links.applied','feature',NULL,'Property deletion Help links','Approved: apply property-delete-help-links',NULL,jsonb_build_object('helpTickets','retained and unlinked','history','one internal note per linked Help ticket'));
