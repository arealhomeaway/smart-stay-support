# Practice run (isolated copy, no live data)

`bun test src/lib/__tests__/ops-fix-2-arrival-upcoming-sql.test.ts` builds an isolated database from the
arrival check packages, runs `preflight.sql`, `apply.sql` and `undo.sql`, and checks:
next 3 days only, earliest first, deadline 2 hours before check-in; today, day 4, cancelled stays,
blocks and stays that already have a check are left out; nothing is created or changed; Team B and
unsigned callers are refused; the demo view is empty; undo removes only the new reader.
Result: 7 pass, 0 fail.

Live preflight (read only): the reader's private helper functions cannot be executed by the read-only
query tool, so the live row count is taken from the stored bookings instead (see preflight.sql).
