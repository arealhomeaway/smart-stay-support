SELECT md5(pg_get_functiondef('public.auto_assign_ticket'::regproc)) = 'f20d1b5e2463ae65cab68c3e809e792e' AS auto_assign_unchanged,
       to_regproc('public.route_morning_waiting') IS NULL AS not_applied,
       NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tickets_morning_wait') AS no_trigger;
