# Operations arrival four steps

**STAGED ONLY.** Apply only after Emily says exactly `Approved: apply operations-arrival-four-steps`. Nothing in this package changes a switch, schedule, deadline, existing owner, past result, homeowner email or Breezeway write.

## What changes

- Four required stored answers: `clean`, `lock`, `work_orders`, `details`. The old `home` answer remains retained and accepted for compatibility, but is not a fifth required answer.
- The existing step saver preserves the captured EXECUTE grants, checks the same Operations authority/ownership as canonical completion, rejects closed/cleared/archived work and appends history only when an answer or reminder changes.
- Existing `private.arrival_check_complete` adds the four-answer requirement. Its ownership, deadline/result computation, issue ticket, ticket closure and add-only scorecard path remain unchanged. Unknown connectivity stays NULL; checking readiness does not invent a connection or battery fact.
- `complete_arrival_check_steps` composes that canonical function with the actual current time. Both old and new completion paths enforce all four answers.
- The authenticated existing reader advertises `four_steps_enabled`, stored progress, property and booking time. The new screen refuses closure before that marker is present.
- Approval of the **latest** clean clears existing open recheck reminders and appends history. It does not check the clean answer for the coordinator. Older clean approval does not clear the reminder.

## Approval and execution

1. Verify `sha256sum -c CHECKSUMS.sha256` from this folder.
2. Run `preflight.sql` read-only: exact captured function and ACL drift checks, absent-symbol checks, and current status counts.
3. Re-run isolated practice: `bun test src/lib/__tests__/arrival-four-steps-sql.test.ts --timeout=30000`.
4. After the exact approval, apply `01_four_steps.sql` and the existing audit mechanism in one transaction. Audit action: `operations_arrival_four_steps_applied`, entity type `migration`, entity label `operations-arrival-four-steps`, approving Admin as actor, before/after containing the captured function fingerprints and the four enabled keys. No outbound verification send is included.
5. Read back definitions, grants, readiness marker, unchanged switches/schedules and unchanged prior result/owner counts; exercise a separately authorized test arrival through save/reload/close.

## Undo

Run `undo/01_four_steps.sql` transactionally. It restores the **exact** three captured definitions and execute grants and removes only this package's new wrapper and reminder trigger/function. It never removes a check, stored answer, ticket or history line.

Isolated practice: 12 tests passed, including each missing answer, retry-safe changed-answer history, real on-time/missed results, anonymous/wrong-owner refusal, newest-clean reminder release and exact definition/ACL undo retaining data.

## Known remaining scope, not hidden

- No per-stay Breezeway guidebook or lock/battery snapshot was found in the live arrival data. The screen uses the existing home's guidebook and explicitly reports unavailable connectivity/battery. Per-stay ingestion is not supplied by this package.
- Existing coordinator SELECT rules expose only checks assigned to/completed by them, and reservation reads are Admin-only. This package does **not** widen those policies. A canonical Operations list/read projection is still needed for unclaimed/check-in-wide coordinator visibility and booking labels. Admin signed-in rendering is verified, coordinator rendering is not.
- Playbook link and Guest reviews replacement are not finished by this package.
- Bulk “completed on time” is excluded: rewriting old missed/late facts as on-time would conflict with the spec's unchanged accurate scorecard capture. Needs an explicit decision on how to record the historical correction, not cosmetic relabeling.
