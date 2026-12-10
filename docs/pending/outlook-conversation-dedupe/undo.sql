-- Disable the new function without removing receipts or historical records.
REVOKE ALL ON FUNCTION public.ingest_outlook_lead(jsonb) FROM service_role;
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label,reason)
VALUES('98bd6696-4018-4965-b645-0471c5ae3925','Admin','outlook_conversation_dedupe.undo','function','Outlook Direct Booking intake','Disabled atomic reader; receipts and all records retained. Revert matching app code before resuming intake.');