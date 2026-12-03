# extension-check-ins (Help Ticket #83, second request)

Not applied. Apply only after Emily writes exactly `Approved: apply extension-check-ins`.

## What changes
- Reads active OwnerRez blocks whose title contains `exten`, including the existing misspelling `extention`.
- Matches the current stay on the same home ending on the block start, so planned checkout and guest first name come from the synced reservation.
- Shows a check-in date 14 days before the block starts. No guest message, ticket, alert or OwnerRez write is created.
- Operations staff record outreach, waiting, follow-up, extension, not extending, block shortening and checkout. Each save adds one permanent history event.
- The Operations Supervisor, Director of Operations, manager or Admin can close a started check-in. Closed records and their history stay readable.
- New check-in rows are written only when a person saves an update, never on page load. OwnerRez reservations, properties and the After-stay blocks list are unchanged.

## Files and order
1. `00-preflight.sql`: confirms the new objects are absent and the reservation source is present.
2. `01-apply.sql`: two workflow/history tables, access rules, one list reader, one update action and one close action.
3. `99-undo.sql`: removes only these new objects; existing reservations and homes are untouched.
4. `CHECKSUMS`: SHA-256 for the package files.

## Practice
`src/lib/__tests__/extension-check-ins-sql.test.ts` runs the preflight, apply and undo on an isolated PGlite copy. It covers listing, first save, stale-save refusal, required dates, coordinator close refusal, supervisor close, retained closed history after block cancellation and append-only history.
