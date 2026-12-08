-- Exact undo. Run only in a transaction after reviewing its guards; it refuses real activity.
DO $guard$
DECLARE started timestamptz;
BEGIN
  SELECT (payload->>'started_at')::timestamptz INTO started FROM private.active_owner_year_round_backup WHERE key='meta';
  IF started IS NULL THEN RAISE EXCEPTION 'No package backup; this undo does not apply.'; END IF;
  IF EXISTS(SELECT 1 FROM public.ao_appliance_verifications WHERE status<>'pending') THEN RAISE EXCEPTION 'An appliance verification was completed; preserve that work.'; END IF;
  IF EXISTS(SELECT 1 FROM public.onboarding_tasks t WHERE t.id IN ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003')
    AND (t.status<>'open' OR t.completed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.onboarding_task_breezeway_links l WHERE l.task_id=t.id))) THEN RAISE EXCEPTION 'A new essentials-list step has work; preserve it.'; END IF;
  IF EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('N10','A14','A66') AND (
    pc.owner_completed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.ao_contributions x WHERE x.plan_card_id=pc.id)
    OR EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.card_id=pc.id))) THEN RAISE EXCEPTION 'A repeat card has homeowner activity; this undo will not remove it.'; END IF;
  IF EXISTS(SELECT 1 FROM public.owner_notifications n WHERE n.created_at>=started AND (
    n.review_id IN (SELECT (replace(key,'review:',''))::uuid FROM private.active_owner_year_round_backup WHERE key LIKE 'review:%')
    OR n.review_id IN (SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code='A66'))
    AND (n.read_at IS NOT NULL OR n.delivered_at IS NOT NULL OR coalesce(n.email_status,'held') NOT IN ('held','skipped','not_sent'))) THEN
    RAISE EXCEPTION 'A package notice was read or delivered; preserve it and use a compensating change.';
  END IF;
END $guard$;

DELETE FROM public.owner_notifications n WHERE n.created_at>=(SELECT (payload->>'started_at')::timestamptz FROM private.active_owner_year_round_backup WHERE key='meta')
  AND n.read_at IS NULL AND n.delivered_at IS NULL AND coalesce(n.email_status,'held') IN ('held','skipped','not_sent') AND (
    n.review_id IN (SELECT (replace(key,'review:',''))::uuid FROM private.active_owner_year_round_backup WHERE key LIKE 'review:%')
    OR n.review_id IN (SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code='A66'));

UPDATE public.ao_home_plan_cards SET linked_task_id=NULL WHERE linked_task_id IN ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003');
DELETE FROM public.onboarding_tasks WHERE id IN ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003');

WITH removed AS (
  DELETE FROM public.ao_home_plan_cards pc USING public.ao_library_cards c WHERE c.id=pc.card_id AND c.code='A66' RETURNING pc.owner_review_id
) DELETE FROM public.owner_reviews r USING removed WHERE r.id=removed.owner_review_id;
DELETE FROM public.ao_library_cards WHERE code='A66';

UPDATE public.ao_home_plan_cards pc SET join_outcome='locked',unlocked_at=NULL,unlocked_by=NULL,deadline_at=NULL,reminder_at=NULL,cutoff_at=NULL
FROM private.active_owner_year_round_backup b WHERE b.key='plan:'||pc.id::text;
SELECT set_config('resolve.ao_engine_item_update','on',true);
UPDATE public.owner_reviews r SET
  status=b.payload->>'status',recommendation=b.payload->>'recommendation',
  available_from=CASE WHEN b.payload->>'available_from' IS NULL THEN NULL ELSE (b.payload->>'available_from')::timestamptz END,
  respond_by=CASE WHEN b.payload->>'respond_by' IS NULL THEN NULL ELSE (b.payload->>'respond_by')::date END,
  updated_at=(b.payload->>'updated_at')::timestamptz
FROM private.active_owner_year_round_backup b WHERE b.key='review:'||r.id::text;
SELECT set_config('resolve.ao_engine_item_update','',true);

DELETE FROM public.ao_library_card_history h USING public.ao_library_cards c,private.active_owner_year_round_backup b
WHERE c.id=h.card_id AND b.key='card:'||c.id::text AND h.version=(b.payload->>'version')::integer+1;
UPDATE public.ao_library_cards c SET
  title=b.payload->>'title',what_text=b.payload->>'what_text',why_text=b.payload->>'why_text',how_text=b.payload->>'how_text',
  required_output=b.payload->>'required_output',documentation_note=b.payload->>'documentation_note',
  opens_text=b.payload->>'opens_text',lock_rule=b.payload->>'lock_rule',
  linked_template_task_ids=COALESCE((SELECT array_agg(value::uuid) FROM jsonb_array_elements_text(COALESCE(b.payload->'linked_template_task_ids','[]'::jsonb))),'{}'::uuid[]),
  repeat_rule=b.payload->>'repeat_rule',version=(b.payload->>'version')::integer,
  updated_at=(b.payload->>'updated_at')::timestamptz
FROM private.active_owner_year_round_backup b WHERE b.key='card:'||c.id::text;

DELETE FROM public.ao_appliance_verifications;
DROP FUNCTION public.ao_start_appliance_verification(uuid);
DROP FUNCTION public.ao_complete_appliance_verification(uuid,text,jsonb);
DROP TABLE public.ao_appliance_verifications;
DROP FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean);
DROP FUNCTION public.owner_stay_records(uuid,uuid[],boolean);
DROP FUNCTION public.ao_owner_portal_plan(uuid);
