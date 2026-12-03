# ticket-number-alerts (help ticket #79)

Alerts, notes and shift handoff messages made by the database show ticket numbers as `#5262-1226`
(running number, then month and year the ticket was made, Central time), matching the screens.
Stored numbers never change. Clocks, recipients, timing and wording around the number are unchanged.

Changes: adds `public.ticket_display_ref`; replaces only the number text in end_my_shift,
log_feedback_linked_work, notify_ticket_events, notify_ticket_flow_events, private.notify_ticket_note,
record_work_escalate and run_ticket_timed_alerts (definitions captured live Dec 3 2026).
Messages already sent keep their old text.

Order: 00-preflight.sql, 01-apply.sql. Undo: 99-undo.sql restores the captured definitions.
Apply only after `Approved: apply ticket-number-alerts`.
