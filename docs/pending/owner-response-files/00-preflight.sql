DO $pre$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.record_owner_completion_review(uuid,text,text,uuid,text)'::regprocedure)
     IS DISTINCT FROM '2667f91eb41dd125f2f79294149e99ae' THEN
    RAISE EXCEPTION 'record_owner_completion_review changed since the Dec 1 capture.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='owner_request_messages' AND column_name='attachment_document_ids') THEN
    RAISE EXCEPTION 'The response attachment column already exists.';
  END IF;
  IF to_regprocedure('public.record_owner_completion_review(uuid,text,text,uuid,text,uuid[])') IS NOT NULL THEN
    RAISE EXCEPTION 'The file-aware completion review function already exists.';
  END IF;
END $pre$;
