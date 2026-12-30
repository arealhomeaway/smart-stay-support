# Staged change: `runk-start-opportunity-plans`

Status: **APPLIED live Dec 30, 2026** after exact approval (audit `d58ed915-04d0-4ccd-b11f-106ac941b995`). The start created no owner notices or emails. Nothing was published. Later card reminders are not held: four per home come due Jan 1, 2027 at 5 PM Central.

Approval phrase to apply: `Approved: apply runk-start-opportunity-plans`

## Purpose
Start the Active Owner opportunity plans for the two remaining Runk 159th OK LLC homes in program `f33946eb-ccdb-4466-b045-59994f48c1d6` (program start date stays `2027-01-08`):

- **7408 N 159th East Ave (7D Max)**: `c74ff185-daaa-4551-9268-2a51a56e81ae` (closing `2027-01-18`)
- **6619 S. Aster Ave. (7D Max)**: `c469d274-9871-40a7-a579-529cbe8d20ac` (closing `2027-01-29`)

## How it starts the plans
1. `apply.sql` verifies the exact live Active Owner engine function hashes, confirms both homes are included in the active Runk program with `automated = false` and zero cards/reviews, and confirms the program start date is `2027-01-08`.
2. It calls `private.ao_start_home_plan` for each home. That turns each home's Automated homeowner plan switch on (`automated = true`), records `ao_home_plan_settings_history`, and creates the home's stage-appropriate cards and reviews (`onboarding_early`: 69 released cards per home, 52 open and 17 locked).
3. Because Emily has not yet decided whether Runk should receive a "plan is ready" email, `apply.sql` does **not** call `private.ao_plan_ready_notice` and asserts zero new `owner_notifications` rows.
4. It writes one `audit_log` row (`ao.runk_plans_started`).

## Explicit boundaries
- Does not touch `13800 N. Avery Ln. (7D Max)` (`65f2da3c-95ef-4573-9071-56169cee6b88`) or delete any home.
- Does not change the Runk program start date (`2027-01-08`).
- Does not send any owner notices, welcome messages, or "plan is ready" emails.
- Works identically whether applied before or after `avery-delete`.

## Files
- `preflight.sql`: read-only live function-hash and home-state checks.
- `apply.sql`: one-transaction plan start for both homes with zero-notice assertion and audit row.
- `undo.sql`: guarded undo restoring `automated = false` and removing unstarted cards/reviews if no owner activity exists; retains settings history and audit history.
- `CHECKSUMS.txt`: SHA-256 checksums for the staged files.
- `src/lib/__tests__/runk-start-opportunity-plans-sql.test.ts`: isolated PGlite practice of apply, repeat refusal, undo, and post-activity undo refusal.