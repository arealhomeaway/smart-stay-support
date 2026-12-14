# Applied: property-delete-help-links

Approved by Emily with **Approved: apply property-delete-help-links** and applied Dec 14, 2026 as migration 0423.

## Live readback

- Both replacement functions are present with the Help-retention logic.
- New function fingerprints: check `95c3328c5d4901d28c4e456b4e3cdbb6`; delete `8226eae40334ac93bf0950e1988036d4`.
- Authenticated users can execute the checked delete function; anonymous users cannot.
- One `property_delete_help_links.applied` audit row records the exact approval.
- Help tickets with a home link remain 50, and Onboarding homes remain 15: the application itself unlinked or deleted no home/ticket.
- Help #88 remains `new`, unlinked, with its original wording and its one prior internal history note. Its `updated_at` remains Dec 4; this package did not reply to or change the ticket.
- Zero email-log rows and zero homeowner notices were created at or after the application audit time.
- Live Help ticket and Help event tables have no triggers, so the new history-note insert has no notification side effect.

## Verification

- Isolated rehearsal before application: 44 property-deletion tests passed, zero failed. The test fixture was then strengthened to include a real home foreign key on the Help link; its focused rerun is recorded below when complete.
- Signed-in preview as Emily on 2601 W 65th St S: desktop and 390px phone Delete property dialogs opened and cancelled without writes. The existing OwnerRez and other-linked-record blocks remained visible, Delete stayed disabled, there were no page errors or horizontal overflow. This real home has separate blockers, so it does not visually isolate the Help-only case.
- No live home was created, unlinked or deleted for verification. A complete Help-only browser deletion remains unverified and requires a separately approved synthetic test home.
- Automatic preview build after application: OK.
- Full regression started before application and remains tracked in roadmap.md; no publishing.

## Existing files changed

- `docs/decision-register.md`, `docs/specs/*`, `docs/pending/system-map-nov10.md`, `src/lib/AGENTS.md`, `drizzle/AGENTS.md`: governing rules checked; no decision conflict. Only `src/lib/AGENTS.md` gained the canonical Help-retention rule.
- `src/components/property/DeletePropertyMenu.tsx`, `src/lib/property-delete.functions.ts`, `src/lib/property-delete.ts`: read and left unchanged; the existing dialog and caller-authenticated function already accept the database result.
- `src/lib/__tests__/property-delete.test.ts`: existing safety suite run unchanged and passed.
- `src/lib/__tests__/property-delete-help-links.test.ts`: new isolated regression coverage.
- `docs/pending/property-delete-help-links/*`: staged preflight, apply, exact undo, practice, checksums and this readback.
- `roadmap.md`: request status and remaining verification tracked.

No app permission, lifecycle, OwnerRez, Operations ticket, homeowner, Finance, file, notification, email, schedule, switch or publishing rule was changed.
