-- Read-only. Expect: helper absent, every function present and still writing plain numbers.
SELECT to_regprocedure('public.ticket_display_ref(integer,timestamptz)') IS NULL AS helper_absent;
SELECT n.nspname||'.'||p.proname AS fn, pg_get_functiondef(p.oid) ~ '#'' \|\| (NEW|_t|v_t)\.ref' AS plain_numbers
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname||'.'||p.proname IN ('public.end_my_shift','public.log_feedback_linked_work','public.notify_ticket_events','public.notify_ticket_flow_events','private.notify_ticket_note','public.record_work_escalate','public.run_ticket_timed_alerts') ORDER BY 1;
