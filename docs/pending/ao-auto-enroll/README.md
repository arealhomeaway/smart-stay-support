# Automatic Active Owner enrollment, revised Dec 10

Staged only. Apply only on **Approved: apply ao-auto-enroll**. The old Nov 23 implementation is replaced, not applied.

## What changes
- Every authorized originating save keeps using `autoEnrollHome` and the existing durable `active_owner_enrollment_step` checkpoints.
- A service-only adapter validates enabled staff, the exact home and saved Active Owner selection (or the caller's newly added onboarding home). A protected context binds transaction, actor, property, request, exact input, account and checkpoint. Context is deleted before return and rolls back on failure.
- **No global Director, role or authorization helper is broadened.** Eight canonical functions receive only target/checkpoint-bound allowances needed for setup. Their existing identity, date, version, lifecycle, history, notification and welcome rules remain intact. Manual enrollment remains Admin/Director-only.
- Missing email skips login/welcome; missing closing date retains enrollment and a visible follow-up but never invents a date or activates early. Later saves and the existing five-minute pass finish it. No switch or schedule is changed.
- Caller target reads happen under existing access rules before privileged Add property setup. Different actors cannot reuse each other's request receipts.
- Setup follow-ups are service-written, with caller-scoped reads. Existing enrolled homes remain untouched. Welcome delivery still requires its separate wording approval.

## Verification and application
`live-capture/` contains current canonical bodies captured Dec 10. `preflight.sql` verifies definitions, ACLs and absent objects; the stale eight-home assertion is removed. Run preflight immediately before one-transaction application of `apply.sql` after approval. SQL practice runs only in the isolated test `src/lib/__tests__/active-owner-auto-enroll-sql.test.ts`; no live practice writes or sends are permitted.

Without the approved database package, automatic setup is not live. Do not publish this implementation until its prerequisites are applied and a signed-in save/readback is checked.

## Undo
`apply.undo.sql` restores all eight captured canonical bodies and disables the adapter and staff follow-up reads, retaining context/setup tables, successful programs, accounts, receipts and history. Director helpers are never changed or restored. Restore matching app code before resuming automatic setup. Already-created accounts or sent emails cannot be undone by reverting definitions.
