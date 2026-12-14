DROP TRIGGER IF EXISTS tickets_morning_wait ON public.tickets;
DROP FUNCTION IF EXISTS public.route_morning_waiting();
DROP FUNCTION IF EXISTS public.ticket_morning_wait();
DROP FUNCTION IF EXISTS public.ticket_overnight_at(timestamptz);
