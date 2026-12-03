-- #83 after-stay blocks: remember a pet fee, pet deposit or pet in the booking notes.
-- Additive: one nullable column; ingest stores it. Nothing else changes.
ALTER TABLE public.arrival_reservations ADD COLUMN IF NOT EXISTS pet_hint boolean;
COMMENT ON COLUMN public.arrival_reservations.pet_hint IS 'Pet fee, pet deposit or pet in OwnerRez notes (after-stay blocks).';
CREATE OR REPLACE FUNCTION public.arrival_ingest_bookings(_bookings jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  b jsonb;
  _id text;
  _type text;
  _block boolean;
  _title text;
  _n integer := 0;
BEGIN
  IF jsonb_typeof(_bookings) IS DISTINCT FROM 'array' THEN RETURN jsonb_build_object('stored', 0); END IF;
  FOR b IN SELECT * FROM jsonb_array_elements(_bookings) LOOP
    _id := nullif(btrim(b ->> 'id'), '');
    IF _id IS NULL OR nullif(b ->> 'arrival', '') IS NULL THEN CONTINUE; END IF;
    _type := lower(nullif(btrim(b ->> 'type'), ''));
    _block := coalesce((b ->> 'is_block')::boolean, false) OR _type = 'block';
    _title := nullif(btrim(b ->> 'title'), '');
    INSERT INTO public.arrival_reservations AS r
      (ownerrez_booking_id, ownerrez_property_id, property_id, arrival_on, departure_on, check_in_time,
       status, booking_type, is_block, owner_stay, title, guest_id, guest_first_name, adults, children,
       infants, pets, pet_hint, booked_at, first_seen_at, last_seen_at)
    VALUES (_id, nullif(b ->> 'property_id', ''),
      (SELECT p.id FROM public.properties p WHERE p.ownerrez_property_id = nullif(b ->> 'property_id', '')
          AND NOT p.is_demo ORDER BY p.archived_at NULLS FIRST, p.created_at LIMIT 1),
      (b ->> 'arrival')::date, nullif(b ->> 'departure', '')::date, nullif(b ->> 'check_in', ''),
      nullif(b ->> 'status', ''), _type, _block,
      coalesce(_type = 'owner', false)
        OR (_block AND coalesce(_title, '') ~* 'owner[[:space:]]*(stay|use|visit|booking|arrival)'),
      _title, nullif(coalesce(b ->> 'guest_id', b -> 'guest' ->> 'id'), ''),
      nullif(btrim(coalesce(b -> 'guest' ->> 'first_name', split_part(coalesce(b ->> 'guest_name', ''), ' ', 1))), ''),
      nullif(b ->> 'adults', '')::integer, nullif(b ->> 'children', '')::integer,
      nullif(b ->> 'infants', '')::integer, nullif(b ->> 'pets', '')::integer,
      CASE WHEN b ? 'pet_hint' THEN coalesce((b ->> 'pet_hint')::boolean, false) END,
      nullif(coalesce(b ->> 'booked_utc', b ->> 'created_utc'), '')::timestamptz, now(), now())
    ON CONFLICT (ownerrez_booking_id) DO UPDATE SET
      ownerrez_property_id = EXCLUDED.ownerrez_property_id,
      property_id = EXCLUDED.property_id,
      arrival_on = EXCLUDED.arrival_on,
      departure_on = EXCLUDED.departure_on,
      check_in_time = EXCLUDED.check_in_time,
      status = EXCLUDED.status,
      booking_type = EXCLUDED.booking_type,
      is_block = EXCLUDED.is_block,
      owner_stay = EXCLUDED.owner_stay,
      title = EXCLUDED.title,
      guest_id = EXCLUDED.guest_id,
      guest_first_name = EXCLUDED.guest_first_name,
      adults = EXCLUDED.adults, children = EXCLUDED.children, infants = EXCLUDED.infants, pets = EXCLUDED.pets,
      pet_hint = coalesce(EXCLUDED.pet_hint, r.pet_hint),
      booked_at = coalesce(r.booked_at, EXCLUDED.booked_at),
      last_seen_at = now()
    WHERE NOT r.is_test;
    _n := _n + 1;
  END LOOP;
  UPDATE public.arrival_check_state SET last_ingest_at = now(),
         last_ingest = jsonb_build_object('stored', _n, 'at', now()) WHERE id;
  RETURN jsonb_build_object('stored', _n);
END $$;
REVOKE ALL ON FUNCTION public.arrival_ingest_bookings(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.arrival_ingest_bookings(jsonb) TO service_role;
