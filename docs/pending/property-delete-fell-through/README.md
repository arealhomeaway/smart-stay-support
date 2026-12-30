# Delete property: homes whose contract fell through

**Staged only. Not applied.** Apply only on **Approved: apply property-delete-fell-through**.

## Why the delete was refused
Read Dec 30 with the live safety check, signed in as an Admin, and repeated on an isolated copy as the Director of Onboarding. Both gave the same three reasons:
1. An OwnerRez ID is on file. (505149)
2. Finance records are on file. (One empty budget: no lines, amounts, approval, changes or notes.)
3. Other linked records must be kept. (Active Owner enrollment, 69 cards, setup and settings history, welcome email, weekly hours emails, 8 Breezeway work orders, nightly listing-check rows.)

Two more things would have stopped it later: the program names Avery as its main home, so removing the home would also try to remove the whole Runk program; and owner update history and label history refuse every delete.

## What changes
Only for a home still in Onboarding whose Status is **Contract Fell Through**. Admin, Director of Operations and Director of Onboarding use the same Delete property action, typed address and reason.
- The OwnerRez ID and an empty budget no longer block.
- The home leaves the homeowner's program through the existing remove action. The program and its other homes stay. If this was the program's main home, the included home with the earliest closing becomes the main home.
- Program history, the welcome email record, Breezeway work orders, Breezeway bridge history and OwnerRez blocks stay, without the link to the deleted home.
- Everything removed is first copied to a permanent record that Admin and Directors can read. Door, lock and login records are never copied.
- Help tickets keep working as today: kept, unlinked, one note.

Still blocks: tickets, homeowner hours, answers, started or finished cards, budget amounts or lines, guest or owner stays, stored files, a finished program, the program's only home, and any other linked record.

Every other home keeps today's rules. An Active Owner home without that Status gets one extra line telling staff to set it.

## Conflict to approve
Register H9 and its saved rule say a home with an OwnerRez ID cannot be deleted. This package adds the Contract Fell Through exception. H9 is updated when this is applied.

## Existing functions changed
- `check_onboarding_property_delete`, `delete_onboarding_property`: the exception above.
- `guard_owner_lifecycle_writes`, `block_owner_closing_update_event_change`, `guard_owner_closing_update`, `block_property_label_event_change`: one narrow exception each, only inside the checked delete, only for that exact home; row deletes also need the permanent copy first.

No app code changes, so nothing needs publishing. No notice, email or Breezeway call.

## Practice
Isolated PostgreSQL 17 with every live table, function, constraint and trigger, and the real rows for these homes: see `../avery-delete/README.md`. Repository tests: `src/lib/__tests__/property-delete-fell-through-sql.test.ts`.

## Undo
`undo.sql` restores the six exact prior functions. The permanent copy table stays because it holds history.
