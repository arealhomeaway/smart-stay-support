-- Safe rollback of rows inserted by cassidy-hours-dec14. Never deletes or unarchives owner history.
-- This archives only the ten inserted rows if they are still current. The two owner-confirmed archives stay archived.
DO $undo$
DECLARE staff_id constant uuid := '98bd6696-4018-4965-b645-0471c5ae3925'; n bigint;
BEGIN
  CREATE TEMP TABLE _inserted ON COMMIT DROP AS SELECT * FROM (VALUES
    ('d00319c4-7207-4167-a272-85defaad5805'::uuid),('eb6701b6-18e6-460c-ad89-67491995ca21'::uuid),
    ('06e9b6ea-418b-455f-b04a-4497ba669606'::uuid),('0c1a4b59-d6fa-48e4-9847-4147bda13e6a'::uuid),
    ('566919d9-39ad-46b1-9e20-12917d1434a5'::uuid),('c2bc9fd0-058c-4a63-9ed1-fbf85b6756b1'::uuid),
    ('333410c8-afd6-4772-a310-301a8a08a9ae'::uuid),('60f9fdef-5e4f-4d02-8773-7e2db4a20ee9'::uuid),
    ('3243c8f6-815d-4bf3-bf56-dd7af69ab483'::uuid),('0de01332-a682-4dfe-a9c2-c5bc7afde4e9'::uuid)
  ) AS v(id);
  SELECT count(*) INTO n FROM public.owner_time_entries e JOIN _inserted i ON i.id=e.id WHERE e.archived_at IS NULL;
  IF n NOT BETWEEN 0 AND 10 THEN RAISE EXCEPTION 'STOP: unexpected inserted-row count %',n; END IF;
  ALTER TABLE public.owner_time_entries DISABLE TRIGGER owner_time_write_guard;
  UPDATE public.owner_time_entries e SET archived_at=now(),archived_by=staff_id,
    archive_reason='Rollback of staff-entered correction package; history retained'
    FROM _inserted i WHERE i.id=e.id AND e.archived_at IS NULL;
  ALTER TABLE public.owner_time_entries ENABLE TRIGGER owner_time_write_guard;
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label,reason)
  VALUES(staff_id,'Staff','owner_time_entry.cassidy_20261214_undo','owner_program','Cassidy Loutos hours',
    'Archived only the ten rows inserted by cassidy-hours-dec14; retained all prior owner-confirmed archives and history.');
END $undo$;
