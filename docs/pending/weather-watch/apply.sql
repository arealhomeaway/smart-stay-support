-- ARHA Weather Watch: private scan and delivery status. Additive only.
-- Every table is reachable by the server key only: row security is on with no policy
-- and no grant to anon or authenticated. Admin screens read through checked server code.

CREATE TABLE public.weather_watch_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  auto_send boolean NOT NULL DEFAULT false,
  chat_id bigint,
  chat_title text,
  chat_type text,
  bot_id bigint,
  bot_username text,
  verified_at timestamptz,
  verified_by uuid,
  test_sent_at timestamptz,
  test_message_id bigint,
  nws_contact text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT weather_watch_chat_is_daily_operations CHECK (chat_id IS NULL OR chat_id IN (-1002417310347, -2417310347)),
  CONSTRAINT weather_watch_auto_send_needs_proof CHECK (
    NOT auto_send OR (chat_id IS NOT NULL AND bot_id IS NOT NULL AND verified_at IS NOT NULL
      AND test_sent_at IS NOT NULL AND test_sent_at >= verified_at))
);
INSERT INTO public.weather_watch_settings (id) VALUES (true);

CREATE TABLE public.weather_watch_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('scheduled', 'dry_run')),
  sending boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'partial', 'failed', 'abandoned')),
  alerts_complete boolean NOT NULL DEFAULT false,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX weather_watch_runs_started ON public.weather_watch_runs (started_at DESC);
CREATE UNIQUE INDEX weather_watch_one_running ON public.weather_watch_runs ((true)) WHERE finished_at IS NULL;

CREATE TABLE public.weather_watch_grid (
  home_key text PRIMARY KEY,
  lat double precision NOT NULL,
  lon double precision NOT NULL,
  wfo text NOT NULL,
  grid_x integer NOT NULL,
  grid_y integer NOT NULL,
  time_zone text,
  forecast_zone text,
  county_zone text,
  fire_zone text,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.weather_watch_forecasts (
  grid_key text PRIMARY KEY,
  data jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.weather_watch_incidents (
  key text PRIMARY KEY,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.weather_watch_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid REFERENCES public.weather_watch_runs(id) ON DELETE SET NULL,
  incident_key text,
  kind text NOT NULL CHECK (kind IN ('heads_up', 'after_event', 'test')),
  mode text NOT NULL CHECK (mode IN ('live', 'dry_run', 'test')),
  dedupe_key text NOT NULL UNIQUE,
  part integer NOT NULL DEFAULT 1,
  parts integer NOT NULL DEFAULT 1,
  body text NOT NULL,
  status text NOT NULL CHECK (status IN ('dry_run', 'sending', 'sent', 'failed', 'uncertain')),
  attempts integer NOT NULL DEFAULT 1,
  telegram_message_id bigint,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX weather_watch_deliveries_created ON public.weather_watch_deliveries (created_at DESC);
CREATE INDEX weather_watch_deliveries_run ON public.weather_watch_deliveries (run_id);

ALTER TABLE public.weather_watch_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_watch_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_watch_grid ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_watch_forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_watch_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_watch_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weather_watch_settings, public.weather_watch_runs, public.weather_watch_grid,
  public.weather_watch_forecasts, public.weather_watch_incidents, public.weather_watch_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.weather_watch_settings, public.weather_watch_runs, public.weather_watch_grid,
  public.weather_watch_forecasts, public.weather_watch_incidents, public.weather_watch_deliveries TO service_role;

-- One scan at a time. A scan that never finished is released after 8 minutes.
-- Old status rows are trimmed here so the tables stay small.
CREATE FUNCTION public.weather_watch_begin_run(_mode text, _sending boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('weather_watch_run'));
  UPDATE public.weather_watch_runs SET finished_at = now(), status = 'abandoned'
   WHERE finished_at IS NULL AND started_at < now() - interval '8 minutes';
  IF EXISTS (SELECT 1 FROM public.weather_watch_runs WHERE finished_at IS NULL) THEN RETURN NULL; END IF;
  DELETE FROM public.weather_watch_runs WHERE started_at < now() - interval '30 days';
  DELETE FROM public.weather_watch_deliveries WHERE created_at < now() - interval '90 days';
  DELETE FROM public.weather_watch_incidents WHERE updated_at < now() - interval '30 days';
  INSERT INTO public.weather_watch_runs (mode, sending) VALUES (_mode, _sending) RETURNING id INTO _id;
  RETURN _id;
END $$;

-- Claims one message part exactly once across repeat, overlapping and restarted scans.
-- A part that failed for certain may be claimed again (up to 5 tries). A part whose result
-- is unknown is never sent again by itself, so the group cannot get a duplicate.
CREATE FUNCTION public.weather_watch_claim_delivery(
  _run uuid, _incident text, _kind text, _mode text, _dedupe text, _part integer, _parts integer, _body text)
RETURNS TABLE (delivery_id uuid, claimed boolean, delivery_status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.weather_watch_deliveries;
BEGIN
  INSERT INTO public.weather_watch_deliveries (run_id, incident_key, kind, mode, dedupe_key, part, parts, body, status)
  VALUES (_run, _incident, _kind, _mode, _dedupe, _part, _parts, _body, CASE WHEN _mode = 'dry_run' THEN 'dry_run' ELSE 'sending' END)
  ON CONFLICT (dedupe_key) DO NOTHING RETURNING * INTO _row;
  IF _row.id IS NOT NULL THEN RETURN QUERY SELECT _row.id, _mode <> 'dry_run', _row.status; RETURN; END IF;
  SELECT * INTO _row FROM public.weather_watch_deliveries WHERE dedupe_key = _dedupe FOR UPDATE;
  IF _row.status = 'failed' AND _row.attempts < 5 THEN
    UPDATE public.weather_watch_deliveries SET status = 'sending', attempts = attempts + 1, run_id = _run, body = _body, error = NULL, updated_at = now() WHERE id = _row.id;
    RETURN QUERY SELECT _row.id, true, 'sending'::text; RETURN;
  END IF;
  IF _row.status = 'sending' AND _row.updated_at < now() - interval '10 minutes' THEN
    UPDATE public.weather_watch_deliveries SET status = 'uncertain', error = 'The scan stopped before Telegram answered.', updated_at = now() WHERE id = _row.id;
    RETURN QUERY SELECT _row.id, false, 'uncertain'::text; RETURN;
  END IF;
  RETURN QUERY SELECT _row.id, false, _row.status;
END $$;

REVOKE ALL ON FUNCTION public.weather_watch_begin_run(text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.weather_watch_claim_delivery(uuid, text, text, text, text, integer, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.weather_watch_begin_run(text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.weather_watch_claim_delivery(uuid, text, text, text, text, integer, integer, text) TO service_role;

INSERT INTO public.audit_log (action, entity_type, entity_label, reason)
VALUES ('weather_watch.apply', 'migration', 'ARHA Weather Watch tables', 'Weather Watch build, sending off');
