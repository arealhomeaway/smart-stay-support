-- automation-run-history undo: original commands back on the same timing, then remove the new parts.
SELECT cron.schedule('arrival-checks', '* * * * *', $$SELECT public.run_arrival_checks()$$);
SELECT cron.schedule('ticket-timed-alerts', '* * * * *', $$SELECT public.run_ticket_timed_alerts()$$);
SELECT cron.schedule('handoff-reminders', '0 13,14 * * *', $$SELECT public.run_handoff_reminders()$$);
SELECT cron.schedule('bonus-periods', '17 * * * *', 'SELECT private.bonus_sweep(now())');
SELECT cron.schedule('team-records-draw', '5 11,12 * * 1', 'SELECT private.mt_sweep(now())');
SELECT cron.schedule('direct-booking-approval-escalation', '20 seconds', 'SELECT public.escalate_direct_booking_approvals(); SELECT public.release_overnight_direct_bookings();');
SELECT cron.schedule('nightly-export-missed-check', '15 10-13 * * *', $c$ SELECT private.nightly_export_missed_check(); $c$);
DROP FUNCTION IF EXISTS public.automation_job_health();
DROP FUNCTION IF EXISTS private.run_logged(text, text[]);
DROP FUNCTION IF EXISTS public.record_job_run(text, boolean, text, timestamptz);
DROP FUNCTION IF EXISTS private.record_job_run(text, boolean, text, timestamptz);
DROP TABLE IF EXISTS public.automation_job_daily;
DROP TABLE IF EXISTS public.automation_job_status;
