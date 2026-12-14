# Overnight tickets wait for the morning shift (Help #89)

Approved choices (Emily, Dec 14 2026): overnight Routine (p3) and Today (p2) tickets wait
unassigned in Team Queue as "Waiting for the morning shift"; when the overnight window
(coverage_config, 10 p.m. to 8 a.m. Central) ends, the 5-minute check routes them with the normal
rule to the staff responsible. Right now (p1) still goes to on call overnight.

Additive only: a second BEFORE INSERT trigger after tickets_auto_assign, plus
route_morning_waiting (service role only). Unchanged: ticket_route_at, coordinator_for,
auto_assign_ticket, priorities, clocks, SLA, alerts, Direct Booking alerts, Notion imports,
Team B creator-owned tickets, manual assignment, tickets taken by a coordinator on shift.

Apply only on "Approved: apply overnight-morning-wait": run preflight.sql (all true), then
apply.sql through the migration tool. Undo: undo.sql.
