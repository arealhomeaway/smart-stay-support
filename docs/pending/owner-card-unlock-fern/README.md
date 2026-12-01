# owner-card-unlock-fern

Staged Dec 1, 2026. Applied Dec 1, 2026 after the exact approval `Approved: apply owner-card-unlock-fern`, as migration 0393. Live readback confirmed the original card open, the duplicate archived and the send record moved.

## Permanent card rule

- `public.send_task_to_owner_item` now reuses the live `owner_reviews` card already linked to the onboarding Task.
- A prepared, locked or expired linked plan card is opened through the existing `private.ao_unlock` path. An expired plan card is reopened before that call.
- The existing card title and catalog description stay intact. The staff note is appended below the existing description, also saved in `staff_context` and the existing send record.
- The existing send record is moved or refreshed instead of inserting another card. Only a Task with no linked card gets a new `owner_reviews` row.
- `private.guard_owner_lifecycle_writes` gets one narrow exception: the trusted send action may append the note and clear a closed outcome on a card already linked to a Task. Title and every other published wording field stay protected.
- Existing permissions, file sharing, completion, dates, notifications and audit behavior stay in place.

## Fern Ave correction

For 3400 N Fern Ave W, property `e0fc2763-1186-4b5a-9866-2bd9ff86f55d`:

- Archive duplicate `01be095a-f595-4ce6-a718-4bb01ff40c13`; no row is deleted.
- Reopen pre-created catalog card `968f191d-e8a9-4402-aa59-1896e7f891ca`, clear its expired outcome and reopen plan card `93949ada-2aea-4322-9c86-2555d3e2a0a8` through `private.ao_unlock`.
- Move the existing send record for Task `ded2d937-5ec5-4fc1-899a-40986fce57aa` to the catalog card, retaining the original sender, send time and full staff note.
- The catalog description remains first and the staff note follows it.
- The two existing stored, owner-shared PDFs stay on the Task. The moved send record makes them available on the catalog card through the existing file reader.
- `resolve.owner_release_batch` suppresses a new owner notice during this data correction. No email or notification is intentionally created.

## Files

- `00-preflight.sql`: exact function hashes, row state, send record, plan card and PDF checks. It refuses any drift.
- `01-apply.sql`: permanent function changes and the guarded Fern correction in one migration transaction.
- `99-undo.sql`: restores the captured functions and Fern values, moves the send record back, unarchives the duplicate and adds an undo audit line. It does not delete audit history.
- `CHECKSUMS`: SHA-256 for the three SQL files and this README.

## Practice

`src/lib/__tests__/owner-card-unlock-fern-sql.test.ts` runs the exact apply and undo files on an isolated PGlite copy with the real Fern IDs and current engine functions. The preflight's two captured function hashes are adapted to the isolated captures; every row check and the apply/undo SQL stay exact. It covers:

1. The Fern cleanup and both PDF links.
2. Reuse of a separate prepared, locked card without a duplicate owner item.
3. A Task with no linked card still receiving one new card.
4. Undo restoring the captured Fern state.

No live database change, email send or publish is part of staging.
