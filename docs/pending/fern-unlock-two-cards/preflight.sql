-- Read-only preflight for docs/pending/fern-unlock-two-cards
-- Expected:
--   1. private.ao_unlock md5 = b7d9ac48896b41ed3c89c717fab26e73
--   2. public.notify_owner_of_review md5 = 6df7443f26c1a836f752b0997205753c
--   3. Both target cards (A26, A39) are locked, unlocked_at IS NULL, owner_completed_at IS NULL, review_status = 'prepared', responded_at IS NULL
--   4. Both prerequisite onboarding tasks remain open
--   5. Zero existing owner_notifications for the two review IDs

SELECT n.nspname || '.' || p.proname AS fn, md5(pg_get_functiondef(p.oid)) AS md5_hash
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prokind = 'f'
  AND ((n.nspname = 'private' AND p.proname = 'ao_unlock')
    OR (n.nspname = 'public' AND p.proname = 'notify_owner_of_review'))
ORDER BY 1;

SELECT pc.id AS plan_card_id, c.code, c.title, pc.join_outcome, pc.unlocked_at, pc.owner_completed_at, pc.expired_at,
       r.id AS review_id, r.status AS review_status, r.responded_at
FROM public.ao_home_plan_cards pc
JOIN public.ao_library_cards c ON c.id = pc.card_id
JOIN public.owner_reviews r ON r.id = pc.owner_review_id
WHERE pc.id IN (
  '37beb83c-2042-4fdd-9496-a3bf7acdf36f'::uuid,
  '05b04cca-e60d-4260-a2d0-713ccbc3be56'::uuid
)
  AND pc.property_id = 'e0fc2763-1186-4b5a-9866-2bd9ff86f55d'::uuid
  AND pc.program_id = 'c4f09fc4-7c10-4f35-964d-ed183d7691d7'::uuid
ORDER BY c.code;

SELECT id, title, status
FROM public.onboarding_tasks
WHERE id IN (
  '2482d004-b725-4818-ae4f-8ea469a46065'::uuid,
  '0f064f47-a557-43fb-831c-1ee7e63f22ba'::uuid
)
ORDER BY title;

SELECT count(*)::int AS existing_notifications
FROM public.owner_notifications
WHERE review_id IN (
  'a06a2d29-172b-4fe2-a311-1b7f7db4aeb8'::uuid,
  '0d2f3573-7c6a-40b9-b390-c78d66600546'::uuid
);