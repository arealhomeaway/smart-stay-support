-- Read only. Every row must be true.
SELECT 'unchanged: private.guard_owner_lifecycle_writes' AS check_name, md5(pg_get_functiondef('private.guard_owner_lifecycle_writes'::regproc))='8957c4a29dc1fb541772ec12c3bfa63b' AS ok
UNION ALL SELECT 'unchanged: public.check_onboarding_property_delete' AS check_name, md5(pg_get_functiondef('public.check_onboarding_property_delete'::regproc))='95c3328c5d4901d28c4e456b4e3cdbb6' AS ok
UNION ALL SELECT 'unchanged: public.delete_onboarding_property' AS check_name, md5(pg_get_functiondef('public.delete_onboarding_property'::regproc))='8226eae40334ac93bf0950e1988036d4' AS ok
UNION ALL SELECT 'unchanged: private.block_owner_closing_update_event_change' AS check_name, md5(pg_get_functiondef('private.block_owner_closing_update_event_change'::regproc))='0605f2d2f26582a4c9273c11fc19eda0' AS ok
UNION ALL SELECT 'unchanged: private.block_property_label_event_change' AS check_name, md5(pg_get_functiondef('private.block_property_label_event_change'::regproc))='6ef4a031562c9cb537e010d8814d79a4' AS ok
UNION ALL SELECT 'unchanged: private.guard_owner_closing_update' AS check_name, md5(pg_get_functiondef('private.guard_owner_closing_update'::regproc))='d59c9b64360912d2d4ab7a815e9f8bee' AS ok
UNION ALL SELECT 'not already applied', to_regclass('public.property_deletion_records') IS NULL AND to_regprocedure('private.property_fell_through(uuid)') IS NULL
UNION ALL SELECT 'no email run in progress', NOT EXISTS(SELECT 1 FROM public.email_job_runs WHERE finished_at IS NULL);
