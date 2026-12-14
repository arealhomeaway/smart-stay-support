-- Read-only preflight for property-delete-help-links.
SELECT
  md5(pg_get_functiondef('public.check_onboarding_property_delete(uuid)'::regprocedure)) = 'd9a9c9c55b7448a326c738e72910fbce' AS expected_check,
  md5(pg_get_functiondef('public.delete_onboarding_property(uuid,text,text)'::regprocedure)) = 'fb3592d23d74ac31b78cd64313a85090' AS expected_delete,
  to_regclass('public.help_tickets') IS NOT NULL AS help_tickets_present,
  to_regclass('public.help_ticket_events') IS NOT NULL AS help_events_present,
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='help_tickets' AND column_name='property_id' AND is_nullable='YES'
  ) AS nullable_home_link;

SELECT count(*)::int AS linked_help_tickets
FROM public.help_tickets
WHERE property_id IS NOT NULL;

SELECT count(*)::int AS prior_applications
FROM public.audit_log
WHERE action='property_delete_help_links.applied';
