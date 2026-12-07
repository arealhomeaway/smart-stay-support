BEGIN;
REVOKE ALL ON FUNCTION public.record_operations_lead_contact(uuid,text) FROM authenticated,service_role;
COMMENT ON FUNCTION public.record_operations_lead_contact(uuid,text) IS 'DEPRECATED: disabled by approval-package undo';
COMMIT;
