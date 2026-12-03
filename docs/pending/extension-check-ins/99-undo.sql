-- Undo only the extension check-in schema. OwnerRez reservations and homes are untouched.
DROP FUNCTION IF EXISTS public.close_extension_check_in(text, text, timestamptz);
DROP FUNCTION IF EXISTS public.record_extension_check_in(text, text, text, date, date, timestamptz);
DROP FUNCTION IF EXISTS public.extension_check_in_list();
DROP TABLE IF EXISTS public.extension_check_in_events;
DROP TABLE IF EXISTS public.extension_check_ins;
DROP FUNCTION IF EXISTS private.extension_check_in_events_keep();
