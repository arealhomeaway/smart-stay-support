-- Expect pet_hint_columns 0 and ingest_unchanged true.
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='arrival_reservations' AND column_name='pet_hint') AS pet_hint_columns,
       (position('pet_hint' in pg_get_functiondef('public.arrival_ingest_bookings(jsonb)'::regprocedure)) = 0) AS ingest_unchanged;
