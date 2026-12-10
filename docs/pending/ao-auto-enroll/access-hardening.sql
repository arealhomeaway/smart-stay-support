-- Preserve the approved server-only writes even when public-schema defaults
-- automatically grant new tables to anon/authenticated.
REVOKE ALL ON TABLE public.active_owner_enrollment_contexts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.active_owner_enrollment_contexts TO service_role;
REVOKE ALL ON TABLE public.active_owner_setup_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.active_owner_setup_items TO authenticated;
GRANT ALL ON TABLE public.active_owner_setup_items TO service_role;
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label,reason,after_value)
VALUES('98bd6696-4018-4965-b645-0471c5ae3925','Admin','ao_auto_enroll.access_hardened','function','automatic Active Owner enrollment','Remove inherited grants to match the approved server-only writes and caller-scoped follow-up reads.',jsonb_build_object('rowPoliciesChanged',false,'recordsChanged',0));