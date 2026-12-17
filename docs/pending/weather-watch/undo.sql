-- Undo for ARHA Weather Watch. Removes only what apply.sql added. Run in one transaction.
-- Remove the weather-watch-scan schedule first so nothing calls the scan afterwards.
DROP FUNCTION IF EXISTS public.weather_watch_claim_delivery(uuid, text, text, text, text, integer, integer, text);
DROP FUNCTION IF EXISTS public.weather_watch_begin_run(text, boolean);
DROP TABLE IF EXISTS public.weather_watch_deliveries;
DROP TABLE IF EXISTS public.weather_watch_incidents;
DROP TABLE IF EXISTS public.weather_watch_forecasts;
DROP TABLE IF EXISTS public.weather_watch_grid;
DROP TABLE IF EXISTS public.weather_watch_runs;
DROP TABLE IF EXISTS public.weather_watch_settings;
INSERT INTO public.audit_log (action, entity_type, entity_label, reason)
VALUES ('weather_watch.undo', 'migration', 'ARHA Weather Watch tables', 'Weather Watch removed');
