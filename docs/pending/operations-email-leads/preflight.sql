SELECT to_regprocedure('public.record_operations_lead_contact(uuid,text)') AS must_be_absent;
SELECT policyname,cmd,qual,with_check FROM pg_policies WHERE schemaname='public' AND tablename='leads';
-- Existing SELECT: is_internal_staff; UPDATE: is_supervisor OR assigned_to=auth.uid OR created_by=auth.uid.
-- Stop on drift. No policy or existing Direct Booking action is replaced.
