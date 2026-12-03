# automation-run-history

Gives every scheduled job on the Logic and Automations page a real last run, runs this week, and Broken when its last run failed.

- Two small tables: the latest run per job, and a daily count of runs and failures per job (about 20 rows a day in total).
- Seven database-only jobs (arrival checks, ticket alerts, handoff reminders, bonus periods, team records draw, direct booking escalation, nightly export missed check) are re-registered with the same names and timing; their command now runs the same functions in the same order through a recorder.
- Behaviour change, by design: a failing run is recorded and its work rolled back exactly as before; the scheduler itself now reports that run as finished instead of failed. The page reads the recorded result.
- App routes record their own runs (owner alerts pass, mailbox sweep, quarterly scheduler, Breezeway safety sweep, cleaner hours, nightly backup and export). Code is in place; writes are skipped quietly until this is applied.
- Timing for the seven jobs was read from the live schedule list on Dec 3, 2026 (nightly-export-missed-check runs at 15 past 10 to 13 UTC, not the older 10,11).
- Who reads: Admin, Directors, Operations Supervisor. Nobody writes except the jobs.
- Undo: 99-undo.sql restores the original seven commands on the same timing, then removes the new parts.
- Apply only on exact `Approved: apply automation-run-history`.

## Status (Dec 3, 2026)
Applied as migration 0402 with one extra first comment line (a scheduling review note); SQL otherwise identical to 01-apply.sql. Readback: same job ids and timing; arrival checks, ticket alerts and direct booking escalation recorded successful runs within two minutes.
