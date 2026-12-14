# Isolated practice results

Run Dec 14, 2026 with `bun test src/lib/__tests__/property-delete-help-links.test.ts src/lib/__tests__/property-delete.test.ts`.

Result: **44 passed, 0 failed, 121 assertions**.

The new isolated rehearsal loaded the original deletion package plus the current fix-2 function, matched the live function fingerprints, applied `apply.sql`, exercised synthetic homes and Help tickets, refused repeat application, and restored the exact captured definitions with `undo.sql`.

Verified:

- An eligible Onboarding home with a linked Help ticket passes the check.
- The home is removed; the Help ticket, reporter wording, status and original history remain.
- Only the obsolete home link is cleared; one internal note records the removal, with no email fields set.
- Two linked Help tickets are both retained and a different home's ticket remains linked.
- An Operations ticket still blocks deletion; the attempted Help unlink/note and home deletion roll back together.
- Reapplication is refused by the fingerprint guard.
- Undo restores both exact prior function definitions.
- All 39 pre-existing property-deletion authority, lifecycle, safety, atomic-removal, audit and screen-rule tests still pass.

Limits: PGlite uses synthetic rows and the captured canonical deletion functions with a minimal schema. It is not a live browser deletion and does not clone every production trigger. No shared/live data was changed. Signed-in desktop/phone verification remains for after the separately approved live application, using only an approved synthetic test home.
