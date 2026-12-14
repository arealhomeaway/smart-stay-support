# Remove the old Trace test property

**Staged only. Not deleted.** Apply only on **Approved: apply trace-test-delete**, after isolated practice and a verified complete backup of the canonical removal scope.

The target is Test 345, **5253 Trace, Greenwood, IN 46142-9648** (`ac28468b-02a2-44ef-b167-a9783b73936b`). The distinct live **5253 Tracey Jo Rd** property (`908cc8ce-268b-402c-a2aa-8c7aefb67975`, OwnerRez 470695) is protected and must not change.

Dec 10 signed-in canonical safety check: blocked by “Other linked records must be kept.” The identified link is **Help ticket #88**. The existing delete fix is already installed; no schema change is needed. Proposed transaction retains Help #88, messages and status, removes only its obsolete property link with an internal history note, then runs the canonical delete with typed full address and reason. Any remaining safety blocker rolls back the Help change and deletion together. No ticket or Help ticket is deleted; no safety rule is bypassed.

Current canonical scope includes one property, one project, 144 Tasks, 144 linked work items, 144 Task-stage history rows, one project event and two staff notices. Canonical permanent deletion retains its audit. Do not apply until the complete scope is backed up and the isolated full-scope practice succeeds. `undo.sql` explains rollback and backup-only restoration; permanent deletion is not reversible with a simple undo command.

There may be additional protected links beyond Help #88. The live check must pass inside the final transaction or nothing is removed. No email, external task, schedule or publishing is changed.

## Dec 14 backup and copy practice
Completed private full-root row backup, schema/function capture and relevant FK descendant verification. Exact apply.sql passed on the isolated captured copy: target removed, protected home retained, Help #88 retained/unlinked with one history note. Authorization helpers/Task-sync effect isolated, not every production trigger cloned. Live deletion still waits for Approved: apply trace-test-delete. See docs/dec14-approved-work.md.

## Dec 14 live application
Emily supplied Approved: apply trace-test-delete. Four preflight checks passed again; the exact canonical transaction succeeded. Live target/Tasks/work_items are zero, Help #88 is retained with status new, null property link and one note; distinct Tracey Jo Rd remains active with OwnerRez 470695; one property.deleted audit is present. No notices or external sends added.
