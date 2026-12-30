-- Read-only preflight for docs/pending/fern-close-service-agreement
-- Expected live state on Dec 30, 2026:
-- close_owner_opportunity hash a384d1833a7d9daba4710550d05d7053
-- notify_owner_of_review hash 6df7443f26c1a836f752b0997205753c
-- guard_owner_lifecycle_writes hash 8957c4a29dc1fb541772ec12c3bfa63b
-- ao_owner_portal_plan hash 61279c8982d11ae707fa3b08c0917a33
-- A39 is awaiting_owner, unlocked, not expired, not owner-completed, with no response or hours.
-- The DocuSign send task is open; the countersign task completed Dec 16.

SELECT p.oid::regprocedure AS signature, md5(pg_get_functiondef(p.oid)) AS hash
FROM pg_proc p
WHERE p.oid IN (
  'public.close_owner_opportunity(uuid,timestamp with time zone,text)'::regprocedure,
  'public.notify_owner_of_review()'::regprocedure,
  'private.guard_owner_lifecycle_writes()'::regprocedure,
  'public.ao_owner_portal_plan(uuid)'::regprocedure
)
ORDER BY 1;

SELECT r.id AS review_id, r.title, r.status, r.closed_at, r.responded_at, r.owner_decision,
       r.owner_response, r.archived_at, r.updated_at AS review_updated_at,
       pc.id AS plan_card_id, pc.join_outcome, pc.unlocked_at, pc.expired_at,
       pc.owner_completed_at, pc.deadline_at, pc.reminder_at, pc.cutoff_at, pc.reminder_sent_at
FROM public.owner_reviews r
JOIN public.ao_home_plan_cards pc ON pc.owner_review_id = r.id
WHERE r.id = '0d2f3573-7c6a-40b9-b390-c78d66600546'
  AND pc.id = '05b04cca-e60d-4260-a2d0-713ccbc3be56'
  AND r.property_id = 'e0fc2763-1186-4b5a-9866-2bd9ff86f55d'
  AND r.program_id = 'c4f09fc4-7c10-4f35-964d-ed183d7691d7';

SELECT id, title, status, task_kind, completed_at, completed_by
FROM public.onboarding_tasks
WHERE id IN (
  '0f064f47-a557-43fb-831c-1ee7e63f22ba',
  '3be0a421-7355-4ddd-9d6d-540ddf440127'
)
ORDER BY title;

SELECT
  (SELECT count(*)::int FROM public.owner_time_entries
   WHERE review_id = '0d2f3573-7c6a-40b9-b390-c78d66600546') AS time_entries,
  (SELECT count(*)::int FROM public.ao_contributions
   WHERE plan_card_id = '05b04cca-e60d-4260-a2d0-713ccbc3be56') AS contributions,
  (SELECT count(*)::int FROM public.owner_work_saves
   WHERE card_id = '05b04cca-e60d-4260-a2d0-713ccbc3be56') AS owner_saves,
  (SELECT count(*)::int FROM public.owner_request_messages
   WHERE review_id = '0d2f3573-7c6a-40b9-b390-c78d66600546') AS messages,
  (SELECT count(*)::int FROM public.owner_notifications
   WHERE review_id = '0d2f3573-7c6a-40b9-b390-c78d66600546') AS notifications,
  (SELECT count(*)::int FROM public.owner_program_events
   WHERE review_id = '0d2f3573-7c6a-40b9-b390-c78d66600546') AS program_events;

SELECT user_id, role, removed_at
FROM public.program_members
WHERE program_id = 'c4f09fc4-7c10-4f35-964d-ed183d7691d7'
  AND user_id IN (
    '80c6e551-e370-4ab3-bdfd-1cd7f5c39448',
    'b3b78d70-190f-4984-bc2f-a263a74f4ad9'
  )
ORDER BY user_id;
