-- ao-linked-step-files: a file uploaded to an onboarding step that an Active Owner card reads is shared with the homeowner automatically.
CREATE OR REPLACE FUNCTION private.share_ao_linked_step_file()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.entity_type = 'onboarding_task' AND NEW.visibility = 'internal' AND coalesce(NEW.requested_from,'') <> 'owner'
     AND (EXISTS (SELECT 1 FROM public.ao_home_plan_cards WHERE linked_task_id = NEW.entity_id)
          OR EXISTS (SELECT 1 FROM public.owner_reviews WHERE onboarding_task_id = NEW.entity_id AND archived_at IS NULL)) THEN
    NEW.visibility := 'owner_shared';
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION private.share_ao_linked_step_file() FROM PUBLIC;
CREATE TRIGGER documents_share_ao_linked_step BEFORE INSERT ON public.documents
  FOR EACH ROW EXECUTE FUNCTION private.share_ao_linked_step_file();

-- Share the three owner-facing files already uploaded to linked steps. The Fern SOP index (3d354fe0) is left internal on purpose.
DO $b$
DECLARE ids uuid[] := ARRAY['ea94bc64-a099-49a2-a414-684bed66d109','9d8bd3b7-8ec0-4331-a7d6-1a154494368b','b5f197b4-1ed9-4120-8930-cffd97f7c53f']::uuid[]; d record; n int := 0;
BEGIN
  FOR d IN SELECT * FROM public.documents WHERE id = ANY(ids) AND visibility='internal' AND upload_status='stored' AND deleted_at IS NULL AND archived_at IS NULL FOR UPDATE LOOP
    UPDATE public.documents SET visibility='owner_shared' WHERE id=d.id;
    INSERT INTO public.audit_log(actor_id, actor_label, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
    VALUES (NULL,'Admin approved data change','document_shared_with_owner','document',d.id,d.title,'Files on linked Active Owner steps show to the homeowner.',
      jsonb_build_object('visibility','internal'), jsonb_build_object('visibility','owner_shared','ownerNoticeCreated',false));
    n := n + 1;
  END LOOP;
  IF n <> 3 THEN RAISE EXCEPTION 'ao-linked-step-files: expected 3 files, found %', n; END IF;
END $b$;
