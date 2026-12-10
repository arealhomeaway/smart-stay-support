# Trace, duplicate prevention and automatic enrollment

Checked current code, live table/function definitions and ACLs, and Emily's signed-in canonical Trace deletion safety action. The published app was not changed or verified for these fixes.

| Requested element | Status | Evidence and remaining work |
|---|---|---|
| Delete Trace | Not built | Not deleted. Target is Test 345 at 5253 Trace, Greenwood, not live 5253 Tracey Jo Rd. Canonical safety is blocked by Help #88. Proposed staged transaction preserves Help/history, unlinks the old home, then calls canonical deletion. Complete backup, isolated full-scope practice and exact approval are required. |
| Prevent duplicate Direct Bookings | Partly | App and staged atomic creation/history/message receipts built. Isolated tests pass for two requests, replay, moved IDs, preexisting records, rollback and mailbox category settlement. Native two-connection contention is not yet practiced. Existing Michelle requests untouched. |
| Finish auto-enroll | Partly | Staged service-only, protected transaction-bound capability replaces the unsafe broad Director flag. Eight canonical functions have exact-home/checkpoint allowances; global Director and role helpers remain unchanged. Isolated real nested calls, missing detail, identity, actor and undo tests pass. Shared-backend application and real save/readback remain approval-gated. |
| Verification | Partly | Focused tests pass. Full baseline was interrupted after 24 completed batches; a date-sensitive manual-tracker test failed, and old intake mocks required updating for the new atomic save. Full suite has not passed. No publishing. |

## Existing files changed
- `src/lib/outlook-lead.server.ts`: direct insert/history saves become one required atomic service RPC; no unsafe fallback.
- `src/lib/mailbox.server.ts`: new requests settle as created, reused conversation records as linked; category logic preserved.
- `src/lib/active-owner-auto-enroll.functions.ts`: access-read errors fail closed and target access is checked before privileged setup.
- `src/lib/active-owner-auto-enroll.server.ts`: project read errors are visible; retry receipts are actor-bound.
- `src/lib/owner-type-enrollment.server.ts`: failed project reads return a truthful needs-attention result.
- `src/lib/__tests__/fakeIntakeDb.ts`: models atomic request/history/receipt saving for existing intake tests.
- `src/lib/__tests__/active-owner-auto-enroll.test.ts`: cross-actor retries use a new request rather than impersonating the first actor.
- `src/lib/__tests__/operations-email-intake.test.ts` and `portal-requests.test.tsx`: use the required RPC adapter while retaining existing routing/link assertions.
- `docs/pending/ao-auto-enroll/{apply.sql,apply.undo.sql,preflight.sql,practice.sql,README.md,original_is_onboarding_director.sql,CHECKSUMS.sha256}`: unsafe/stale draft replaced by captured target-bound implementation, retained-data undo and accurate limitations.
- `roadmap.md`: records current build, approval and verification blockers.

New server target helper and isolated regression tests were added beside existing enrollment/intake tests; new staged packages and live captures are outside migration history. Root architecture notes were not expanded because the file is already over its budget.

## Approval boundaries
No database writes, deletion, account creation, external email, schedule/switch changes or publishing occurred. Do not apply any package solely because its files exist. `ao-auto-enroll` requires **Approved: apply ao-auto-enroll**; duplicate prevention requires **Approved: apply outlook-conversation-dedupe** after native practice. Trace requires **Approved: apply trace-test-delete** only after backup/practice completion.