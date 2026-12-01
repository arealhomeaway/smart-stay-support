DO $pre$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.send_task_to_owner_item(uuid,text,date)'::regprocedure)
     IS DISTINCT FROM '687018240bf27a987fcdcbe5c7279b41' THEN
    RAISE EXCEPTION 'send_task_to_owner_item changed since the Dec 1 capture.';
  END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='private.guard_owner_lifecycle_writes()'::regprocedure)
     IS DISTINCT FROM '0af5ea64148c0d240f3699c71009c25f' THEN
    RAISE EXCEPTION 'guard_owner_lifecycle_writes changed since the Dec 1 capture.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.owner_reviews
    WHERE id='968f191d-e8a9-4402-aa59-1896e7f891ca'
      AND property_id='e0fc2763-1186-4b5a-9866-2bd9ff86f55d'
      AND program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7'
      AND onboarding_task_id='ded2d937-5ec5-4fc1-899a-40986fce57aa'
      AND title='Respond to furnishing invoices'
      AND recommendation='Invoices that need a homeowner decision must be resolved for furnishing to continue on schedule.'
      AND status='closed' AND closed_at='2026-11-23 15:00:12.59385+00'
      AND outcome='Owner opportunity expired, ARHA completed'
      AND respond_by='2026-11-20' AND archived_at IS NULL
  ) THEN RAISE EXCEPTION 'The pre-created Fern card no longer matches the captured state.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.owner_reviews
    WHERE id='01be095a-f595-4ce6-a718-4bb01ff40c13'
      AND property_id='e0fc2763-1186-4b5a-9866-2bd9ff86f55d'
      AND program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7'
      AND onboarding_task_id IS NULL
      AND title='Share the first onboarding invoice with the Active Owner'
      AND status='awaiting_owner' AND closed_at IS NULL AND archived_at IS NULL
  ) THEN RAISE EXCEPTION 'The duplicate Fern card no longer matches the captured state.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.ao_home_plan_cards
    WHERE id='93949ada-2aea-4322-9c86-2555d3e2a0a8'
      AND owner_review_id='968f191d-e8a9-4402-aa59-1896e7f891ca'
      AND linked_task_id='ded2d937-5ec5-4fc1-899a-40986fce57aa'
      AND card_id='ff23c99c-0291-4b24-b592-15a907353b43'
      AND join_outcome='locked' AND expired_at='2026-11-23 15:00:12.59385+00'
  ) THEN RAISE EXCEPTION 'The Fern plan card no longer matches the captured state.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.owner_item_task_sends
    WHERE review_id='01be095a-f595-4ce6-a718-4bb01ff40c13'
      AND task_id='ded2d937-5ec5-4fc1-899a-40986fce57aa'
      AND sent_by='40de2f41-5596-4ec1-98d7-29e16549a25f'
      AND sent_at='2026-11-18 00:11:53.480384+00'
      AND note=(SELECT recommendation FROM public.owner_reviews WHERE id='01be095a-f595-4ce6-a718-4bb01ff40c13')
  ) THEN RAISE EXCEPTION 'The Fern send record no longer matches the captured state.'; END IF;
  IF (SELECT count(*) FROM public.documents
      WHERE entity_type='onboarding_task' AND entity_id='ded2d937-5ec5-4fc1-899a-40986fce57aa'
        AND id IN ('2301e3f5-b32f-4a55-8194-d5ad08c58892','04dbf44f-0c6a-4306-bd0f-f4762a372236')
        AND upload_status='stored' AND visibility='owner_shared' AND archived_at IS NULL) <> 2 THEN
    RAISE EXCEPTION 'The two Fern invoice PDFs are no longer stored and shared on the Task.';
  END IF;
END $pre$;

SELECT r.id, r.title, r.status, r.closed_at, r.archived_at, r.onboarding_task_id,
       s.review_id AS send_review_id, s.sent_at, s.sent_by
FROM public.owner_reviews r
LEFT JOIN public.owner_item_task_sends s ON s.task_id='ded2d937-5ec5-4fc1-899a-40986fce57aa'
WHERE r.id IN ('01be095a-f595-4ce6-a718-4bb01ff40c13','968f191d-e8a9-4402-aa59-1896e7f891ca')
ORDER BY r.created_at;
