-- Removes only the reader added by apply.sql. No data is touched.
DROP FUNCTION IF EXISTS public.operations_arrival_upcoming(boolean);
INSERT INTO public.audit_log (action, entity_type, entity_label, reason)
VALUES ('ops_fix_2_arrival_upcoming.undo', 'system', 'operations_arrival_upcoming', 'Ops Fix 2: Coming up reader removed');
