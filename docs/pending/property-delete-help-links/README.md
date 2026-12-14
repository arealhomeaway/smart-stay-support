# Property deletion keeps Help tickets

Applied Dec 14, 2026 after Emily's exact approval, as migration 0423. See `APPLIED.md` for live readback and remaining verification limits.

## Ticket and cause

Help ticket #88 reports that Kati could not delete the test home at 5253 Trace. The live check treated the home's own Help ticket as an unrelated protected record and returned "Other linked records must be kept." The Trace home was removed on Dec 14 through the separately approved `trace-test-delete` transaction, which retained and unlinked Help #88. This package fixes the general path so the same manual workaround is not needed again.

## Exact change

- `check_onboarding_property_delete`: Help tickets no longer count as unrelated linked records. Every existing lifecycle, OwnerRez, Operations ticket, homeowner hours/decision, Finance, stored-file, shared-home and other-record guard stays in place.
- `delete_onboarding_property`: after all existing checks and the typed-address/reason confirmation pass, lock Help tickets, set only their obsolete `property_id` to null, and add one internal Help history note per linked ticket. Then run the existing canonical removal loop unchanged.
- Preserve each Help ticket's number, reporter, wording, status, attachments and prior history. No Help ticket is deleted. No email or notification is sent.
- Add the preserved Help count to the permanent property-deletion audit. The function result also includes that count; the existing app result parser accepts it without a code change.
- `undo.sql`: restore the two exact live function definitions captured before this package. It does not relink homes or remove any history/audit rows.

## Verification

`src/lib/__tests__/property-delete-help-links.test.ts` uses an isolated PGlite copy of the installed deletion functions, never the shared database. It checks:

1. A linked Help ticket does not block an otherwise eligible Onboarding home.
2. Deletion retains the ticket and its original history, removes only the home link and adds one internal note.
3. Multiple tickets on the deleted home are retained while another home's ticket is untouched.
4. An Operations ticket still blocks deletion and rolls back the Help unlink/note.
5. Reapplication is refused by the function fingerprint guard.
6. Undo restores both captured function definitions.

Run `bun test src/lib/__tests__/property-delete-help-links.test.ts src/lib/__tests__/property-delete.test.ts`.

## Live application boundary

Run `preflight.sql` immediately before applying. It must show both expected fingerprints, nullable Help home links and no prior application. Apply through the database migration tool in one transaction only after the exact approval above. No live home, Help ticket, status, email job, switch or publish is changed by staging this package.
