# Delete 13800 N. Avery Ln.

**Staged only. Nothing is deleted.** Apply only on **Approved: apply avery-delete**, after `property-delete-fell-through` is applied.

Target: 13800 N Avery Ln, Camby, Indiana 46113 (`65f2da3c-95ef-4573-9071-56169cee6b88`). Program: Runk 159th OK LLC (`f33946eb-ccdb-4466-b045-59994f48c1d6`).

`apply.sql` calls the checked Delete property action once, as the approving Admin. In the same transaction it confirms the other two homes and their enrollments are identical, the program is identical except its main home, program history only grew, and no notice or email was created. Any difference puts everything back.

## Result on the isolated copy, Dec 30
- Avery, its 69 cards (52 open, 17 locked) and its onboarding project are gone. Open items on the homeowner's page for this program: 52 before, 0 after.
- 7408 N 159th East Ave and 6619 S. Aster Ave. identical and still included. The program stays active, with 7408 N 159th East Ave as its main home.
- 278 permanent copies saved. The program's earlier history rows all stay, plus one removal row and one main home row.
- No Help tickets are linked to this home. 0 outside calls, notices or emails.
- A second run is refused. `undo.sql` put every record back identical, except the last-updated time on the 8 Breezeway work orders.

## Not changed by this
- The OwnerRez listing 505149 and Breezeway home 1596953 stay as they are in those systems. Nothing in Resolve recreates the home by itself.
- The program start date stays Jan 8, 2027, which came from Avery's closing. The remaining expected closings are Jan 18 and Jan 29, 2027.
- The other two homes have no opportunity plan started, so the homeowner will have no open opportunities until someone starts one.

## Undo
`undo.sql` restores the home from the permanent copies with the same IDs, on a separate approval. It pauses record triggers inside one transaction so nothing is sent.
