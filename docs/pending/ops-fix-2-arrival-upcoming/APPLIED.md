# Operations Fix 2 of 3: applied and verified

Applied Dec 15, 2026 (6:01 PM Central) after Emily's exact approval, `Approved: apply ops-fix-2-arrival-upcoming`.

## Application checks
- All package files matched `CHECKSUMS` before application.
- Re-ran the read-only live preflight: every column true; 19 stored check-ins in the next 3 days.
- Applied as migration `0426_ops_fix_2_arrival_upcoming`; the applied SQL matches `apply.sql` byte for byte.
- Read back: `public.operations_arrival_upcoming(boolean)` exists; authenticated and service role may run it, anonymous may not; one audit row `ops_fix_2_arrival_upcoming.apply`.
- No table, row, clock, alert or job changed. No emails or notices.

## Signed-in screen check (as an Admin, preview)
- /routines, Arrival checks: Coming up lists 16 check-ins reading "Opens on the arrival day" on desktop (1280) and phone (390). No page errors, no sideways scroll.

## Cleaning reviews for real homes (item 8), turned on at Emily's approval
- `app_settings.departure_review_live_homes` = enabled true, started_at 2026-12-16 00:02:06 UTC (Dec 15, 6:02 PM Central), written the same way as `set_departure_review_live`, with one audit row `departure_review_live.on`.
- Read back right after: `departure_reviews` still 3 rows. Nothing retroactive: only departure cleans finished after the start time get a review.
- The matching pass runs from the published five-minute job, so reviews start appearing after Fix 2 is published.
