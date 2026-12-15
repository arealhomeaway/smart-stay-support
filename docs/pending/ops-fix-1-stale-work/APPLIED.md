# Operations Fix 1 of 3: applied and verified

Applied Dec 15, 2026 after Emily's exact approval, `Approved: apply ops-fix-1-stale-work`.

## Application checks
- Re-ran the read-only live preflight: the reviewed `private.bonus_facts` fingerprint matched; 55 Direct Bookings, 151 arrival checks and 151 linked tickets were eligible; the new columns were absent.
- All approved package files matched `CHECKSUMS` before application.
- Applied as migration `0425_ops_fix_1_stale_work`; the applied SQL matches `apply.sql` byte for byte.
- One application audit row: `ops_fix_1_stale_work.applied`.

## Live after counts
| Check | Result |
|---|---:|
| Old non-demo Direct Bookings still open with no reply after 72 hours | 0 |
| Non-demo Direct Bookings marked Expired, no reply | 55 |
| Old non-test arrival checks still open past check-in | 0 |
| Arrival checks closed as Not recorded, not on scorecards | 151 |
| Linked arrival Tickets still open | 0 |
| Arrival cleanup history notes | 151 |
| Team B Old backlog reviews closed by the migration | 0; display-only move, as approved |

`private.bonus_facts` now excludes rows marked `scorecard_excluded_at`; reviewed hash after the exact-text patch: `c834f69295619f4a675d229fdeeb06b7`.

## Permissions and delivery
- `direct_booking_expiry_sweep` and `arrival_not_recorded_sweep`: service role only; anonymous and authenticated execute = false.
- `reopen_expired_direct_booking` and `close_old_backlog_reviews`: authenticated execute = true, with their in-function leadership checks; anonymous execute = false.
- One grouped in-app Operations Supervisor alert records the 55 expired requests; email status `none`.
- Owner notifications and email log rows created during application: 0.

## Signed-in screen checks
Checked as Emily on the preview after application, without pressing Reopen, Close all or changing a record.
- Direct Bookings: Expired 55 opens 55 cards labelled Expired, no reply, each with Reopen.
- Routine Work: Arrival checks 0 open and No arrival checks open.
- Team B: Old backlog opens the old review rows with Close all as reviewed late; no reviews were closed.
- Home: 128 open Tickets, comprising Team A 5, Team B 118 and Other/no team 5. Arrival Tickets no longer inflate the shared count.
- Oversight initially showed Not available for both arrival totals. Their unsupported `properties!inner` join was corrected to the existing `arrival_checks.is_test` marker in `src/components/operations/OverdueArrivalChecksCard.tsx`; both the old overdue total and the new Not recorded total had the same invalid join. The screen then showed 0 overdue and 151 Not recorded, last 7 days.
- Browser page errors after the correction: 0. Latest automatic build/typecheck: OK.
- Focused Ops Fix 1 tests: 13 passed, zero failed, including a regression check preventing the unsupported arrival home join.

Full regression: running; result will be recorded here when complete.

Nothing was published. The approved Escalated change remains label-only, the manual escalation chain and Ticket escalation data were not changed, and no Team B review was closed or recalculated.
