# Staged change: `fern-unlock-two-cards`

Status: **APPLIED live Dec 29, 2026, 21:23:26 UTC** after Emily's exact approval. Audit row `9ca1c755-52de-4e32-a66c-d7fd81ea0bcf`. Data change only, no migration. Do not run again.
Approval phrase to apply: `Approved: apply fern-unlock-two-cards`

## Purpose
Unlock exactly two Active Owner cards for **3400 N Fern Avenue** (Rachel Ramsey / Mike Ramsey, co-owner):
1. **A26 — Review the floor plan** (`ao_home_plan_cards.id = 37beb83c-2042-4fdd-9496-a3bf7acdf36f`, `owner_reviews.id = a06a2d29-172b-4fe2-a311-1b7f7db4aeb8`)
2. **A39 — Review and sign the homeowner service agreement** (`ao_home_plan_cards.id = 05b04cca-e60d-4260-a2d0-713ccbc3be56`, `owner_reviews.id = 0d2f3573-7c6a-40b9-b390-c78d66600546`)

## Explicit boundaries
- Unlocks **only** A26 and A39 on `property_id = e0fc2763-1186-4b5a-9866-2bd9ff86f55d`, `program_id = c4f09fc4-7c10-4f35-964d-ed183d7691d7`.
- Does **not** mark any onboarding plan tasks complete ("Upload the floor plans" and "Send the Property Management Agreement through DocuSign" stay open).
- Does **not** change P03 (towels, linens and guest supplies), P04 (kitchen and household items), or any event-triggered cards (A30, A35, A51, N10).
- Does **not** change the Active Owner page layout for anyone.
- Sends **zero** owner notices or emails:
  - Sets transaction-local `resolve.owner_release_batch = 'on'` during `private.ao_unlock(...)` so `notify_owner_of_review()` creates no `owner_notifications` row.
  - Clears `reminder_at` and `cutoff_at` on these two unlocked cards so `ao_process_clocks()` never queues a future reminder email.

## Files
- `preflight.sql`: read-only live checks (function hashes, exact target rows still locked/prepared, untouched tasks and other cards).
- `apply.sql`: single-transaction unlock of A26 and A39 + `audit_log` entry.
- `undo.sql`: guarded reversal back to locked/prepared state (refuses if the homeowner has already responded or logged hours).
- `CHECKSUMS.txt`: SHA-256 checksums for all files in this folder.

## After approval and application
1. Re-run `preflight.sql` against the live database.
2. Apply `apply.sql` in one transaction.
3. Verify `owner_notifications` has 0 new rows for both review IDs.
4. Check the Active Owner portal as Rachel Ramsey (`rachelramsey39@gmail.com`) and as Mike Ramsey (`mmramsey@gmail.com`) to confirm both cards show as open.