-- Run after 01 inside BEGIN ... ROLLBACK: a hint is stored and kept when a later sync sends none.
SELECT public.arrival_ingest_bookings('[{"id":"practice-pet","arrival":"2030-01-01","departure":"2030-01-20","pet_hint":true}]');
SELECT public.arrival_ingest_bookings('[{"id":"practice-pet","arrival":"2030-01-01","departure":"2030-01-20"}]');
SELECT pet_hint FROM public.arrival_reservations WHERE ownerrez_booking_id='practice-pet'; -- expect true
