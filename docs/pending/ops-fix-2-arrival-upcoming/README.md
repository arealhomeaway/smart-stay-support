# ops-fix-2-arrival-upcoming (staged, not applied)

Ops Fix 2 of 3, item 1. Adds the "Coming up" section to the arrival check list.

What it does: adds one read-only database reader, `operations_arrival_upcoming`, that lists
check-ins in the next 3 days that will get an arrival check. It uses the same rule that decides
which arrivals get a check at 6 AM, so the list matches what will open. Same access as the
arrival list (Team A and leadership).

What it does not do: it changes no table, row, clock, alert, job or existing function. Arrival
checks are still created at 6 AM on the arrival day. No emails or notices.

Before: the screen shows Today and an empty Coming up.
After: Coming up lists the next 3 days of check-ins, each reading "Opens on the arrival day".

Files: `preflight.sql` (read only), `apply.sql`, `undo.sql` (drops the reader), `CHECKSUMS`.
Practice run: the reader body was run read-only against the live database as a plain query
(see practice-results.md).

Apply only after: **Approved: apply ops-fix-2-arrival-upcoming**
