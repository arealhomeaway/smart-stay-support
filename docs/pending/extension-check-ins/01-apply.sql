-- Extension check-ins: OwnerRez stays and blocks remain canonical. These tables hold only staff workflow and append-only history.
CREATE TABLE public.extension_check_ins (
  ownerrez_block_id text PRIMARY KEY REFERENCES public.arrival_reservations(ownerrez_booking_id),
  property_id uuid NOT NULL REFERENCES public.properties(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'contacted', 'waiting', 'extended', 'not_extending', 'checked_out', 'closed')),
  extension_until date,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL,
  closed_at timestamptz,
  closed_by uuid
);
GRANT SELECT ON public.extension_check_ins TO authenticated;
GRANT ALL ON public.extension_check_ins TO service_role;
ALTER TABLE public.extension_check_ins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Operations staff read extension check-ins" ON public.extension_check_ins
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'tech')
  );

CREATE TABLE public.extension_check_in_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ownerrez_block_id text NOT NULL REFERENCES public.extension_check_ins(ownerrez_block_id),
  kind text NOT NULL CHECK (kind IN ('contacted', 'waiting', 'follow_up', 'extended', 'not_extending', 'block_shortened', 'checked_out', 'closed')),
  note text,
  extension_until date,
  block_end_on date,
  author_id uuid NOT NULL,
  author_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.extension_check_in_events TO authenticated;
GRANT ALL ON public.extension_check_in_events TO service_role;
ALTER TABLE public.extension_check_in_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Operations staff read extension check-in history" ON public.extension_check_in_events
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'tech')
  );

CREATE OR REPLACE FUNCTION private.extension_check_in_events_keep()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN
  RAISE EXCEPTION 'Extension check-in history is kept and cannot be changed.';
END
$f$;
CREATE TRIGGER extension_check_in_events_keep BEFORE UPDATE OR DELETE ON public.extension_check_in_events
  FOR EACH ROW EXECUTE FUNCTION private.extension_check_in_events_keep();

CREATE OR REPLACE FUNCTION public.extension_check_in_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private' AS $f$
DECLARE
  _me uuid := auth.uid();
  _can_close boolean;
  _today date := (now() AT TIME ZONE 'America/Chicago')::date;
  _rows jsonb;
BEGIN
  IF NOT (public.has_role(_me, 'admin') OR public.has_role(_me, 'manager') OR public.has_role(_me, 'tech')) THEN
    RAISE EXCEPTION 'Only Operations staff can read extension check-ins.';
  END IF;
  _can_close := public.has_role(_me, 'admin') OR public.has_role(_me, 'manager')
    OR public.holds_functional_role(_me, 'ops_supervisor') OR public.holds_functional_role(_me, 'director_ops');
  SELECT coalesce(jsonb_agg(row_json ORDER BY sort_closed, due_on, home_name), '[]'::jsonb) INTO _rows
  FROM (
    SELECT
      CASE WHEN coalesce(c.status, 'open') = 'closed' THEN 1 ELSE 0 END AS sort_closed,
      b.arrival_on - 14 AS due_on,
      coalesce(p.address_line1, p.name, 'Home') AS home_name,
      jsonb_build_object(
        'blockId', b.ownerrez_booking_id,
        'bookingId', stay.ownerrez_booking_id,
        'propertyId', b.property_id,
        'home', jsonb_build_object(
          'name', p.name, 'nickname', p.nickname, 'address_line1', p.address_line1,
          'unit', p.unit, 'city', p.city, 'state', p.state, 'postal_code', p.postal_code,
          'ownerrez_property_id', p.ownerrez_property_id
        ),
        'guestFirstName', stay.guest_first_name,
        'blockTitle', b.title,
        'blockStart', b.arrival_on,
        'blockEnd', b.departure_on,
        'checkoutOn', coalesce(stay.departure_on, b.arrival_on),
        'nights', b.departure_on - b.arrival_on,
        'checkInDueOn', b.arrival_on - 14,
        'status', coalesce(c.status, 'open'),
        'extensionUntil', c.extension_until,
        'updatedAt', c.updated_at,
        'updatedBy', latest.author_name,
        'closedAt', c.closed_at,
        'closedBy', closer.full_name,
        'events', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', e.id, 'kind', e.kind, 'note', e.note,
            'extensionUntil', e.extension_until, 'blockEndOn', e.block_end_on,
            'authorName', e.author_name, 'createdAt', e.created_at
          ) ORDER BY e.created_at DESC)
          FROM public.extension_check_in_events e WHERE e.ownerrez_block_id=b.ownerrez_booking_id
        ), '[]'::jsonb)
      ) AS row_json
    FROM public.arrival_reservations b
    JOIN public.properties p ON p.id=b.property_id
    LEFT JOIN public.extension_check_ins c ON c.ownerrez_block_id=b.ownerrez_booking_id
    LEFT JOIN public.profiles closer ON closer.id=c.closed_by
    LEFT JOIN LATERAL (
      SELECT s.ownerrez_booking_id, s.guest_first_name, s.departure_on
      FROM public.arrival_reservations s
      WHERE s.property_id=b.property_id AND NOT s.is_block AND NOT s.is_test
        AND s.departure_on=b.arrival_on AND lower(coalesce(s.status, '')) NOT LIKE 'cancel%'
      ORDER BY s.booked_at DESC NULLS LAST, s.ownerrez_booking_id DESC LIMIT 1
    ) stay ON true
    LEFT JOIN LATERAL (
      SELECT e.author_name FROM public.extension_check_in_events e
      WHERE e.ownerrez_block_id=b.ownerrez_booking_id ORDER BY e.created_at DESC LIMIT 1
    ) latest ON true
    WHERE b.is_block AND b.title ~* 'exten' AND b.departure_on IS NOT NULL
      AND (
        c.ownerrez_block_id IS NOT NULL OR (
          NOT b.is_test AND lower(coalesce(b.status, '')) NOT LIKE 'cancel%'
          AND b.departure_on >= _today - 45 AND b.arrival_on <= _today + 60
          AND NOT p.is_demo AND p.archived_at IS NULL AND p.active IS NOT FALSE
        )
      )
  ) rows;
  RETURN jsonb_build_object('rows', _rows, 'canClose', _can_close);
END
$f$;

CREATE OR REPLACE FUNCTION public.record_extension_check_in(
  _block_id text, _outcome text, _note text, _extension_until date, _block_end_on date, _expected_updated_at timestamptz
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private' AS $f$
DECLARE
  _me uuid := auth.uid();
  _block public.arrival_reservations%rowtype;
  _current public.extension_check_ins%rowtype;
  _exists boolean;
  _author text;
  _status text;
  _event uuid;
  _now timestamptz := now();
BEGIN
  IF NOT (public.has_role(_me, 'admin') OR public.has_role(_me, 'manager') OR public.has_role(_me, 'tech')) THEN
    RAISE EXCEPTION 'Only Operations staff can record extension check-ins.';
  END IF;
  IF _outcome NOT IN ('contacted', 'waiting', 'follow_up', 'extended', 'not_extending', 'block_shortened', 'checked_out') THEN
    RAISE EXCEPTION 'Choose a valid update.';
  END IF;
  _note := nullif(btrim(coalesce(_note, '')), '');
  IF char_length(coalesce(_note, '')) > 2000 THEN RAISE EXCEPTION 'Keep the note to 2,000 characters.'; END IF;
  IF _outcome='extended' AND _extension_until IS NULL THEN RAISE EXCEPTION 'Choose the new departure date.'; END IF;
  IF _outcome='block_shortened' AND _block_end_on IS NULL THEN RAISE EXCEPTION 'Choose the new block end date.'; END IF;

  SELECT * INTO _block FROM public.arrival_reservations
    WHERE ownerrez_booking_id=_block_id AND is_block AND title ~* 'exten';
  IF NOT FOUND THEN RAISE EXCEPTION 'This extension hold was not found.'; END IF;
  IF _outcome='extended' AND _extension_until <= _block.arrival_on THEN
    RAISE EXCEPTION 'The new departure must be after the planned checkout.';
  END IF;
  IF _outcome='block_shortened' AND _block_end_on < _block.arrival_on THEN
    RAISE EXCEPTION 'The block end cannot be before the block start.';
  END IF;

  SELECT * INTO _current FROM public.extension_check_ins WHERE ownerrez_block_id=_block_id FOR UPDATE;
  _exists := FOUND;
  IF _exists AND (_expected_updated_at IS NULL OR _current.updated_at <> _expected_updated_at) THEN
    RAISE EXCEPTION 'This check-in was updated by someone else. Reload and try again.';
  END IF;
  IF NOT _exists AND _expected_updated_at IS NOT NULL THEN
    RAISE EXCEPTION 'This check-in was updated by someone else. Reload and try again.';
  END IF;
  IF _exists AND _current.status='closed' THEN RAISE EXCEPTION 'This check-in is closed.'; END IF;

  SELECT coalesce(nullif(btrim(full_name), ''), email, 'Operations staff') INTO _author
    FROM public.profiles WHERE id=_me;
  _author := coalesce(_author, 'Operations staff');
  _status := CASE
    WHEN _outcome='contacted' THEN 'contacted'
    WHEN _outcome IN ('waiting', 'follow_up') THEN 'waiting'
    WHEN _outcome='extended' THEN 'extended'
    WHEN _outcome='not_extending' THEN 'not_extending'
    WHEN _outcome='checked_out' THEN 'checked_out'
    ELSE coalesce(_current.status, 'open')
  END;

  IF _exists THEN
    UPDATE public.extension_check_ins SET status=_status,
      extension_until=CASE WHEN _outcome='extended' THEN _extension_until ELSE extension_until END,
      updated_at=_now, updated_by=_me WHERE ownerrez_block_id=_block_id;
  ELSE
    INSERT INTO public.extension_check_ins
      (ownerrez_block_id, property_id, status, extension_until, created_by, updated_by)
    VALUES (_block_id, _block.property_id, _status,
      CASE WHEN _outcome='extended' THEN _extension_until ELSE NULL END, _me, _me);
  END IF;
  INSERT INTO public.extension_check_in_events
    (ownerrez_block_id, kind, note, extension_until, block_end_on, author_id, author_name, created_at)
  VALUES (_block_id, _outcome, _note, _extension_until, _block_end_on, _me, _author, _now)
    RETURNING id INTO _event;
  RETURN jsonb_build_object('blockId', _block_id, 'status', _status, 'updatedAt', _now, 'eventId', _event);
END
$f$;

CREATE OR REPLACE FUNCTION public.close_extension_check_in(_block_id text, _note text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private' AS $f$
DECLARE
  _me uuid := auth.uid();
  _current public.extension_check_ins%rowtype;
  _author text;
  _event uuid;
  _now timestamptz := now();
BEGIN
  IF NOT (
    public.has_role(_me, 'admin') OR public.has_role(_me, 'manager')
    OR public.holds_functional_role(_me, 'ops_supervisor') OR public.holds_functional_role(_me, 'director_ops')
  ) THEN RAISE EXCEPTION 'The Operations Supervisor or a Director closes extension check-ins.'; END IF;
  _note := nullif(btrim(coalesce(_note, '')), '');
  IF char_length(coalesce(_note, '')) > 2000 THEN RAISE EXCEPTION 'Keep the note to 2,000 characters.'; END IF;
  SELECT * INTO _current FROM public.extension_check_ins WHERE ownerrez_block_id=_block_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Record a guest update before closing this check-in.'; END IF;
  IF _expected_updated_at IS NULL OR _current.updated_at <> _expected_updated_at THEN
    RAISE EXCEPTION 'This check-in was updated by someone else. Reload and try again.';
  END IF;
  IF _current.status='closed' THEN
    RETURN jsonb_build_object('blockId', _block_id, 'status', 'closed', 'updatedAt', _current.updated_at, 'eventId', NULL);
  END IF;
  SELECT coalesce(nullif(btrim(full_name), ''), email, 'Operations leadership') INTO _author
    FROM public.profiles WHERE id=_me;
  _author := coalesce(_author, 'Operations leadership');
  UPDATE public.extension_check_ins SET status='closed', closed_at=_now, closed_by=_me, updated_at=_now, updated_by=_me
    WHERE ownerrez_block_id=_block_id;
  INSERT INTO public.extension_check_in_events
    (ownerrez_block_id, kind, note, author_id, author_name, created_at)
  VALUES (_block_id, 'closed', _note, _me, _author, _now) RETURNING id INTO _event;
  RETURN jsonb_build_object('blockId', _block_id, 'status', 'closed', 'updatedAt', _now, 'eventId', _event);
END
$f$;

REVOKE ALL ON FUNCTION public.extension_check_in_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_extension_check_in(text, text, text, date, date, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_extension_check_in(text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extension_check_in_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_extension_check_in(text, text, text, date, date, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_extension_check_in(text, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.extension_check_in_list() TO service_role;
GRANT EXECUTE ON FUNCTION public.record_extension_check_in(text, text, text, date, date, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_extension_check_in(text, text, timestamptz) TO service_role;
