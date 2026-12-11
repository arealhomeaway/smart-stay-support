DROP TRIGGER IF EXISTS documents_share_ao_linked_step ON public.documents;
DROP FUNCTION IF EXISTS private.share_ao_linked_step_file();
UPDATE public.documents d SET visibility='internal' FROM public.audit_log a
 WHERE a.action='document_shared_with_owner' AND a.reason='Files on linked Active Owner steps show to the homeowner.' AND a.entity_id=d.id;
-- Files uploaded after apply keep owner_shared; list them with:
-- SELECT id,title FROM documents WHERE visibility='owner_shared' AND created_at > '<apply time>';
