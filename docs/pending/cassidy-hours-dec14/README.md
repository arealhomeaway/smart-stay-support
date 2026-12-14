# Cassidy Loutos hours corrections and written-list entries (Dec 14, 2026)

Authorized by Emily's three delegated Dec 14 requests: apply the three named corrections, add the seven Dec 8–14 written-list entries, then add the eighth Dec 14 meeting-email entry. No owner notice or email.

## Live read before staging

- Program `9fdad6ba-a752-458f-9ac6-b7a33193607c`, active and real, owner login Cassidy Loutos & Niko Mangola.
- 13 stored entries; eight current counted entries; 740 minutes = 12 hr 20 min.
- The Dec 5 floor-plan row is `eba50c39-7639-4a17-bf6b-30c8a912123b` (60 minutes).
- The retained Dec 1 floor-plan row is `6873147c-d111-4a29-ae97-3e33f176e61b`.
- The mood-board original `c3b6a375-d73a-4979-90bc-121d4ce88dbd` was amended to `97b80de3-7c21-4f47-b40c-fa1408c5f12b`, then to the retained floor-plan row. Restoring the mood board requires archiving the overwritten middle version while retaining the later floor-plan row, then adding the owner-confirmed Dec 2 correction to the original.
- The estimate original `d1c5cd1e-5722-4ac8-8993-543ec761a36e` is Dec 1, 20 minutes.

## Apply contents

1. Archive the Dec 5 duplicate with reason `Duplicate confirmed by owner`; never delete it.
2. Archive only the overwritten middle mood-board amendment, preserving the later floor-plan entry, and insert the Dec 2, 60-minute Cassidy mood-board correction linked to the original.
3. Insert the Dec 2, 30-minute estimate correction linked to the original.
4. Insert exactly eight written-list entries (265 minutes), each linked to the included home and marked `Entered by staff on the owner's behalf from her written list`.
5. Add ten program history events and twelve audit rows. Do not add the Dec 5 utilities line.
6. Use the existing correction pace hold; call no owner notification or email writer.

Expected final: 23 stored entries, 16 current counted entries, 1,015 minutes = 16 hr 55 min. Net change from the original total: +275 minutes = +4 hr 35 min.

## Safety

- `preflight.sql`: read-only exact-state checks and before total.
- `apply.sql`: one atomic statement with advisory lock, exact fingerprints, fixed unused IDs, trigger restoration and full postconditions.
- `practice.ts`: isolated PGlite copy of the 13 live-entry shapes; runs the exact `apply.sql`, verifies all text/totals/history/no-notice checks, then proves a second apply is refused.
- `apply.undo.sql`: archive-only safe rollback of the ten inserted rows. Consistent with the owner-history rule, it never deletes or unarchives the two owner-confirmed archived rows. This is not an exact restoration of the prior current-entry chain.
- `SHA256SUMS`: package checksums.

The two live writer-identity guards are paused only inside the atomic statement and restored before audit writes. Validation, immutable-content, report-invalidation and correction pace-hold triggers remain active. Any failure rolls back the statement and its trigger changes.

Apply was directly authorized by Emily's `Apply all three fixes` and subsequent `Please also add` / `Add it the same way` instructions for these exact rows. Re-run preflight immediately before application and read back all current rows, totals, history and notice/email counts afterward.
