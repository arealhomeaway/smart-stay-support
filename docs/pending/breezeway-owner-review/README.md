# Breezeway review and approved homeowner details

## Status

Staged only. Nothing in this folder has been applied to the live backend. No Breezeway approval, reopen, comment, task completion or homeowner publication has run.

Apply only after Emily writes exactly: **Approved: apply breezeway-owner-review**.

## Behavior after approval and application

- Completed Breezeway work is captured through the existing incoming bridge. There is no historical capture or backfill and no new scheduled job.
- One review page keeps department access: Onboarding staff see Onboarding work, Operations staff see Operations work, and Directors and Admins see both. Finance-only, homeowner and vendor accounts have no review access.
- Only checked answers can update mapped Home Profile fields. Only checked, owner-safe answers and eligible report photos can be published to the homeowner. Internal notes, access, contact, private and payment text are never published.
- Approval reuses the existing close/approve action. Send-back reuses reopen/comment. External calls are reserved and reconciled; an uncertain result is not blindly repeated.
- New onboarding links require staff approval before their linked Task can complete. Existing links keep their previous behavior. Send-back reopens a new-rule linked Task with the reason and project history.
- Homeowners see approved details only for Approved maintenance, inspection and cleaning work. Created, In Progress, Finished, Closed, Deleted and unknown states show no checklist answers or photos.
- Admin manages versioned checklist mappings on Integrations. The app and database allow the same 82 existing editable Home Profile fields; protected codes, links and computed fields are excluded.

## Files

- `apply.sql`: additive capture, mapping, review and publication tables; append-only history; guarded server actions; new-link completion holds; approved-only owner reader.
- `preflight.sql`: read-only live-definition hashes and absent-object checks. Run this first.
- `captured-live.sql`: exact pre-change definitions returned by `pg_get_functiondef` for the four replaced functions.
- `practice.sql`: structural and privilege checks for a practice database only. It is not an external-write test.
- `undo.sql`: exact function restoration followed by removal of the new objects. Destructive to the new review history; use only on Emily's explicit undo request after a verified backup.
- `CHECKSUMS.txt`: SHA-256 for every staged file.

## Apply sequence

1. Confirm the preview build and focused tests pass.
2. Run `preflight.sql` and stop on any mismatch.
3. Verify `CHECKSUMS.txt` against the reviewed files.
4. Apply `apply.sql` only after the approval phrase above.
5. Run `practice.sql` in the practice environment; do not use live work as a test fixture.
6. Exercise a new isolated fixture: capture a completed task, map answers, approve with selected owner details, confirm Home Profile and linked Task behavior, then check the homeowner view. Exercise send-back and uncertain-result recovery separately. These steps call Breezeway and require Emily's verification-send approval.
7. Leave existing links and historical completed work untouched.

## Verified during staging

- Live Breezeway requirements reads were performed previously: one completed task returned no requirements and another returned 111 items. No external write was made.
- The four live function definitions were re-read on 2026-12-16 and captured byte for byte in `captured-live.sql`.
- Top-level SQL syntax parses locally. Full PL/pgSQL execution and external-write recovery have not been practiced.
- Focused app tests cover response parsing, owner-safe text and photo eligibility, field mapping, checked-answer selection, department page access, owner presentation and existing completion gates.
