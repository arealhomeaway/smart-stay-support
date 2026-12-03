-- Expected before apply: every existing_* value is false and reservation_source_ready is true.
SELECT
  to_regclass('public.extension_check_ins') IS NULL AS check_ins_absent,
  to_regclass('public.extension_check_in_events') IS NULL AS events_absent,
  NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('extension_check_in_list', 'record_extension_check_in', 'close_extension_check_in')) AS functions_absent,
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='arrival_reservations'
      AND column_name='ownerrez_booking_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='arrival_reservations'
      AND column_name='title'
  ) AS reservation_source_ready;
