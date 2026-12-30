# Staged change: `fern-close-service-agreement`

Status: **STAGED, not applied live**. No owner notices or emails have been sent. Nothing has been published.

Approval phrase to apply: `Approved: apply fern-close-service-agreement`

## Purpose
Close only **A39, Review and sign the homeowner service agreement**, for Rachel Ramsey and Mike Ramsey at **3400 N Fern Avenue** because the Property Management Agreement countersign step was completed Dec. 16.

- Property: `e0fc2763-1186-4b5a-9866-2bd9ff86f55d`
- Program: `c4f09fc4-7c10-4f35-964d-ed183d7691d7`
- Review: `0d2f3573-7c6a-40b9-b390-c78d66600546`
- Plan card: `05b04cca-e60d-4260-a2d0-713ccbc3be56`

## How it closes
1. `apply.sql` verifies the exact live function hashes, card state, unanswered state, task state and absence of owner activity.
2. It calls the existing caller-authenticated `public.close_owner_opportunity` staff action with an optimistic version and the reason: "Completed outside Resolve: the Property Management Agreement was countersigned on Dec 16."
3. It sets the linked plan card's `expired_at` to the same staff closure time. The existing `portalCardView` rule presents that as **Closed**, not owner-completed.
4. `owner_completed_at`, `responded_at`, `owner_decision` and `owner_response` stay empty. No hours are added or changed.
5. The transaction checks that no `owner_notifications` row was created and writes one `audit_log` row.

## Explicit boundaries
- Closes only A39 for this one home and program.
- Does not mark `Send the Property Management Agreement through DocuSign` complete; it stays open.
- Does not change the completed `Review and countersign the Property Management Agreement` task.
- Does not change A26, the kitchen/household items card, towels/linens/guest supplies, event-triggered cards, or any other card.
- Does not send owner notices, reminders, welcome messages or emails.
- Does not change the Active Owner page layout or any program membership.

## Files
- `preflight.sql`: read-only live state and function-hash checks.
- `captured-live.sql`: exact captured staff-close, owner-notice and owner-write-guard definitions for isolated practice only.
- `apply.sql`: one-transaction, exact-state staff closure with audit history.
- `undo.sql`: guarded reopening to the captured state; refuses after owner activity and retains close history.
- `CHECKSUMS.txt`: SHA-256 checksums for the staged files.
- `src/lib/__tests__/fern-close-service-agreement-sql.test.ts`: isolated PGlite practice of apply, repeat refusal, both homeowners' views, undo and post-activity undo refusal.

## After approval and application
1. Re-run `preflight.sql` and apply `apply.sql` in one transaction.
2. Read the A39 review and plan card: review `closed`, card `expired_at` set, `owner_completed_at` empty.
3. Confirm zero new owner notifications for this review and no new hours or answers.
4. Check the homeowner card list as Rachel and as Mike. A39 must no longer be open; it should appear as closed/finished for both.
5. Confirm the linked DocuSign task is still open and every other card is unchanged.
