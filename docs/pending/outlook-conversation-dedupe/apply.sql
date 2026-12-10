-- Approval only: Approved: apply outlook-conversation-dedupe
CREATE TABLE public.outlook_lead_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 mailbox text NOT NULL,
 message_id text NOT NULL,
 internet_message_id text,
 conversation_id text,
 lead_id uuid NOT NULL REFERENCES public.leads(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(mailbox,message_id)
);
GRANT ALL ON public.outlook_lead_receipts TO service_role;
ALTER TABLE public.outlook_lead_receipts ENABLE ROW LEVEL SECURITY;
-- No browser policy or grant: mailbox provenance is service-only.
CREATE UNIQUE INDEX outlook_lead_receipt_internet ON public.outlook_lead_receipts(mailbox,internet_message_id) WHERE internet_message_id IS NOT NULL;
CREATE INDEX outlook_lead_receipt_lead ON public.outlook_lead_receipts(lead_id);
CREATE INDEX outlook_lead_source_conversation ON public.leads ((source_detail->>'mailbox'),(source_detail->>'conversation_id'),created_at);

CREATE FUNCTION public.ingest_outlook_lead(_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r jsonb:=_input->'row'; s jsonb:=r->'source_detail'; box text:=lower(btrim(s->>'mailbox'));
 msg text:=nullif(btrim(s->>'message_id'),''); internet text:=nullif(btrim(s->>'internet_message_id'),'');
 conv text:=nullif(btrim(s->>'conversation_id'),''); saved public.leads; receipt public.outlook_lead_receipts;
 is_new boolean:=false; demo boolean:=coalesce((r->>'is_demo')::boolean,false); kind_value text:=r->>'kind';
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Outlook intake runs only on the server.' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR s->>'origin' IS DISTINCT FROM 'outlook'
 OR box IS NULL OR box='' OR msg IS NULL OR kind_value IS NOT NULL AND kind_value<>'direct_booking'
 OR length(msg)>2048 OR length(coalesce(internet,''))>2048 OR length(coalesce(conv,''))>2048
 OR length(coalesce(_input->>'note',''))>6000 THEN RAISE EXCEPTION 'Invalid Outlook request.'; END IF;
 -- Message lock handles a moved Graph ID; conversation lock closes the race
 -- between two different emails before either integration event is settled.
 PERFORM pg_advisory_xact_lock(hashtextextended('outlook-message:'||box||':'||coalesce(internet,msg),0));
 IF conv IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('outlook-conversation:'||box||':'||conv,0)); END IF;
 SELECT * INTO receipt FROM outlook_lead_receipts WHERE mailbox=box AND
  (message_id=msg OR internet IS NOT NULL AND internet_message_id=internet) ORDER BY created_at,id LIMIT 1;
 IF FOUND THEN
  SELECT * INTO saved FROM leads WHERE id=receipt.lead_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'The saved Outlook request is unavailable. Review before retrying.'; END IF;
 ELSE
  -- Include existing pre-package records. Never merge or archive existing duplicates.
  SELECT * INTO saved FROM leads l WHERE lower(l.source_detail->>'mailbox')=box
   AND l.source_detail->>'origin'='outlook' AND l.is_demo=demo AND l.kind IS NOT DISTINCT FROM kind_value
   AND ((conv IS NOT NULL AND l.source_detail->>'conversation_id'=conv)
    OR l.source_detail->>'message_id'=msg OR internet IS NOT NULL AND l.source_detail->>'internet_message_id'=internet)
   ORDER BY l.created_at DESC,l.id DESC LIMIT 1;
  IF NOT FOUND THEN
   INSERT INTO leads(contact_name,email,phone,company,preferred_channel,assigned_to,source,source_detail,stage,requirements,notes,is_demo,kind,subject,portal_link)
   VALUES(r->>'contact_name',r->>'email',r->>'phone',r->>'company','email',(r->>'assigned_to')::uuid,
    (r->>'source')::public.lead_source,s,'new',r->>'requirements',r->>'notes',demo,kind_value,r->>'subject',r->>'portal_link') RETURNING * INTO saved;
   is_new:=true;
  END IF;
  INSERT INTO lead_activity(lead_id,channel,outcome,note,to_stage,occurred_at)
  VALUES(saved.id,'email',CASE WHEN is_new THEN 'Created from Outlook' ELSE 'Reply from Outlook' END,
   _input->>'note',CASE WHEN is_new THEN 'new'::public.lead_stage ELSE NULL END,coalesce((s->>'received_at')::timestamptz,now()));
  INSERT INTO outlook_lead_receipts(mailbox,message_id,internet_message_id,conversation_id,lead_id) VALUES(box,msg,internet,conv,saved.id);
 END IF;
 RETURN jsonb_build_object('leadId',saved.id,'contactName',coalesce(saved.contact_name,''),'source',saved.source,'created',is_new);
END $$;
REVOKE ALL ON FUNCTION public.ingest_outlook_lead(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_outlook_lead(jsonb) TO service_role;
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label,reason,after_value)
VALUES('98bd6696-4018-4965-b645-0471c5ae3925','Admin','outlook_conversation_dedupe.apply','function','Outlook Direct Booking intake','Prevent concurrent same-conversation requests through atomic creation and durable message receipts.',jsonb_build_object('existingRequestsChanged',0));