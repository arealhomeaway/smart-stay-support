-- ao-transparent-files: on an Active Owner home, every file uploaded to an onboarding step is visible to the homeowner.
CREATE OR REPLACE FUNCTION private.share_ao_linked_step_file()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.entity_type = 'onboarding_task' AND NEW.visibility = 'internal' AND coalesce(NEW.requested_from,'') <> 'owner'
     AND (EXISTS (SELECT 1 FROM public.ao_home_plan_cards WHERE linked_task_id = NEW.entity_id)
          OR EXISTS (SELECT 1 FROM public.owner_reviews WHERE onboarding_task_id = NEW.entity_id AND archived_at IS NULL)
          OR EXISTS (SELECT 1 FROM public.onboarding_tasks t JOIN public.owner_program_properties e ON e.property_id = t.property_id
                      JOIN public.owner_programs p ON p.id = e.program_id
                     WHERE t.id = NEW.entity_id AND e.archived_at IS NULL AND p.archived_at IS NULL AND p.status <> 'closed')) THEN
    NEW.visibility := 'owner_shared';
  END IF;
  RETURN NEW;
END $f$;

-- A home that joins Active Owner later: its existing step files become visible when it is enrolled.
CREATE OR REPLACE FUNCTION private.share_step_files_on_enroll()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record;
BEGIN
  IF NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;
  FOR d IN SELECT doc.id, doc.title FROM public.documents doc JOIN public.onboarding_tasks t ON t.id = doc.entity_id
    WHERE doc.entity_type = 'onboarding_task' AND t.property_id = NEW.property_id AND doc.visibility = 'internal'
      AND coalesce(doc.requested_from,'') <> 'owner' AND doc.deleted_at IS NULL AND doc.archived_at IS NULL FOR UPDATE OF doc
  LOOP
    UPDATE public.documents SET visibility = 'owner_shared' WHERE id = d.id;
    INSERT INTO public.audit_log(actor_id, actor_label, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
    VALUES (NULL, 'Active Owner enrollment', 'document_shared_with_owner', 'document', d.id, d.title,
      'Active Owner homes share every onboarding step file.', jsonb_build_object('visibility','internal'), jsonb_build_object('visibility','owner_shared'));
  END LOOP;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION private.share_step_files_on_enroll() FROM PUBLIC;
CREATE TRIGGER enrollment_share_step_files AFTER INSERT ON public.owner_program_properties
  FOR EACH ROW EXECUTE FUNCTION private.share_step_files_on_enroll();

-- Not about her home: take ARHA_Verified_SOP_Export_Index.docx off Rachel's estimate step (archived, kept in history, never shown).
DO $a$
DECLARE d public.documents;
BEGIN
  SELECT * INTO d FROM public.documents WHERE id='3d354fe0-4579-43a6-964a-7e039fbec9a2' AND visibility='internal' AND archived_at IS NULL AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ao-transparent-files: Fern SOP index not in captured state'; END IF;
  UPDATE public.documents SET archived_at=now() WHERE id=d.id;
  INSERT INTO public.audit_log(actor_id, actor_label, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
  VALUES (NULL,'Admin approved data change','document_archived','document',d.id,d.title,'Not about this home; removed from the step before files become visible.',
    jsonb_build_object('archivedAt',NULL), jsonb_build_object('archived',true));
END $a$;

-- Share the 3 staff-only step files on current Active Owner homes.
DO $b$
DECLARE ids uuid[] := ARRAY(SELECT d.id FROM public.documents d JOIN public.onboarding_tasks t ON t.id=d.entity_id
   JOIN public.owner_program_properties e ON e.property_id=t.property_id AND e.archived_at IS NULL
   JOIN public.owner_programs p ON p.id=e.program_id AND p.archived_at IS NULL AND p.status <> 'closed'
   WHERE d.entity_type='onboarding_task' AND d.visibility='internal' AND coalesce(d.requested_from,'')<>'owner' AND d.deleted_at IS NULL AND d.archived_at IS NULL);
  d record; n int := 0;
BEGIN
  FOR d IN SELECT * FROM public.documents WHERE id = ANY(ids) FOR UPDATE LOOP
    UPDATE public.documents SET visibility='owner_shared' WHERE id=d.id;
    INSERT INTO public.audit_log(actor_id, actor_label, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
    VALUES (NULL,'Admin approved data change','document_shared_with_owner','document',d.id,d.title,'Active Owner homes share every onboarding step file.',
      jsonb_build_object('visibility','internal'), jsonb_build_object('visibility','owner_shared','ownerNoticeCreated',false));
    n := n + 1;
  END LOOP;
  IF n <> 3 THEN RAISE EXCEPTION 'ao-transparent-files: expected 3 files, found %', n; END IF;
END $b$;

-- Open the 624 Daniel Court floor plan card (A26) quietly, the same way the engine adds an open card.
DO $c$
DECLARE pc public.ao_home_plan_cards; c public.ao_library_cards; rid uuid; demo boolean; f1 text; f2 text;
BEGIN
  SELECT x.* INTO pc FROM public.ao_home_plan_cards x JOIN public.ao_library_cards l ON l.id=x.card_id
   WHERE x.property_id='2ac3120b-cec9-4735-b4b6-c130bdab63fd' AND l.code='A26' AND x.join_outcome='already_covered'
     AND x.owner_review_id IS NULL AND x.unlocked_at IS NULL FOR UPDATE OF x;
  IF NOT FOUND THEN RAISE EXCEPTION 'ao-transparent-files: Daniel Court A26 not in captured state'; END IF;
  SELECT * INTO c FROM public.ao_library_cards WHERE id=pc.card_id;
  SELECT p.is_demo INTO demo FROM public.owner_programs p WHERE p.id=pc.program_id;
  f1:=current_setting('resolve.owner_release_batch',true); f2:=current_setting('resolve.ao_engine_item_update',true);
  PERFORM set_config('resolve.owner_release_batch','on',true); PERFORM set_config('resolve.ao_engine_item_update','on',true);
  INSERT INTO public.owner_reviews(program_id, property_id, phase, stage, title, recommendation, status, source_type,
      owner_action_type, onboarding_task_id, is_demo, created_by, task_type)
    VALUES (pc.program_id, pc.property_id, 'onboarding', c.stage_window, c.title, 'Coming soon', 'prepared', 'onboarding', 'participate',
      CASE WHEN EXISTS (SELECT 1 FROM public.owner_reviews WHERE onboarding_task_id=pc.linked_task_id) THEN NULL ELSE pc.linked_task_id END,
      coalesce(demo,false), NULL, 'property_specific')
    RETURNING id INTO rid;
  UPDATE public.ao_home_plan_cards SET owner_review_id=rid, join_outcome='locked' WHERE id=pc.id;
  IF NOT private.ao_unlock(pc.id, NULL) THEN RAISE EXCEPTION 'ao-transparent-files: Daniel Court A26 did not open'; END IF;
  UPDATE public.ao_home_plan_cards SET join_outcome='open' WHERE id=pc.id;
  INSERT INTO public.audit_log(actor_id, actor_label, action, entity_type, entity_id, entity_label, reason, before_value, after_value)
    VALUES (NULL,'Admin approved data change','ao_card_opened','owner_review',rid,c.title,'Open the floor plan card so the homeowner sees the floor plans.',
      jsonb_build_object('planCardId',pc.id,'joinOutcome','already_covered','coveredReason',pc.covered_reason,'coveredSource',pc.covered_source,'coveredItemId',pc.covered_item_id),
      jsonb_build_object('ownerNoticeCreated',false));
  PERFORM set_config('resolve.owner_release_batch',coalesce(f1,''),true); PERFORM set_config('resolve.ao_engine_item_update',coalesce(f2,''),true);
END $c$;
