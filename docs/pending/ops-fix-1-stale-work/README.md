# ops-fix-1-stale-work (applied Dec 15, 2026)
Approval words: `Approved: apply ops-fix-1-stale-work`

Applied as migration `0425_ops_fix_1_stale_work`; live counts, permissions and screen evidence are in `APPLIED.md`.

Adds (additive only): leads.expired_at / expiry_alerted_at / expiry_reopened_at, arrival_checks.scorecard_excluded_at;
functions direct_booking_expiry_sweep (service role), reopen_expired_direct_booking (Supervisor, Directors, Admin),
arrival_not_recorded_sweep (service role), close_old_backlog_reviews (Supervisor, Directors, Admin);
exact-text patch of private.bonus_facts so arrival checks with scorecard_excluded_at never count (fingerprint checked).
The five-minute job already calls both sweeps and skips quietly until applied.

One-time runs inside apply.sql (live counts Dec 15 00:43 UTC, preflight.sql re-reads them):
| Cleanup | Before | After |
|---|---:|---:|
| Direct Bookings, no reply over 72 h, no outcome (non-demo) | 55 open | 0 open, 55 Expired, no reply; one grouped in-app alert to the Operations Supervisor |
| Open arrival checks past check-in | 151 open | 0 open, 151 Not recorded, not on scorecards |
| Matching OwnerRez arrival tickets | 151 open | 0 open (closed, history note added) |
| Team B Old backlog (work finished > 14 days ago, open) | Maintenance 116, Inspection 82, Lawn 87 in live tabs | moved to Old backlog tab by display rule; no data change; nothing closed until a Supervisor presses Close all as reviewed late |

Not changed: ticket escalation data (label-only fix in code), the manual escalation chain, submitted weekly scorecards,
scorecard_records history, Breezeway and OwnerRez syncs, clocks for other tickets.
Forward rule: an arrival check still open 24 h after check-in closes as Not recorded and keeps result missed (not on time).
Direct Booking forward rule: no reply 72 h after arrival (or Reopen) alerts the Operations Supervisor in app; 2 h later, still no reply, it expires.
Undo: undo.sql restores bonus_facts exactly (fingerprint verified) and removes the functions; columns stay; expired requests can be cleared.
Practice: not run on an isolated copy (no sandbox database role for private schema); preflight read-only checks passed live.
