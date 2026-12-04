# Operations Breezeway send guard

Purpose: turn on the existing Breezeway send flow for Operations tickets while internal Resolve work orders remain off.

- `up.sql` changes only `private.refuse_internal_work_orders()`. A ticket-sourced outbound row is allowed with no internal Work Order only when the existing outbound switch is on, the ticket and home are live non-demo records, the home is verified to the same Breezeway home, and the Admin sending scope allows the home.
- The existing onboarding exception and all standalone internal Work Order refusals stay unchanged. Existing triggers, function ownership and ACL are retained by `CREATE OR REPLACE`.
- `undo.sql` is the exact live function captured Dec 4, 2026.
- `live-capture/` preserves that definition for the isolated apply/undo test.
- `src/lib/__tests__/operations-breezeway-send-sql.test.ts` practices the change in PGlite only.

## Preflight

1. `sha256sum -c CHECKSUMS` in this folder.
2. Live `md5(pg_get_functiondef('private.refuse_internal_work_orders()'::regprocedure))` must be `1c328e2e90d6a878f86f322982169155`.
3. Confirm triggers `work_orders_internal_switch` and `breezeway_outbound_internal_switch` still call this function.
4. Confirm `internal_work_orders=false`; do not turn it on. `breezeway_outbound=true` was read live Dec 4, 2026 at 14:10 UTC, updated `2026-09-22 14:48:35.035855+00`.
5. Apply only after exactly `Approved: apply operations-breezeway-send`.

## After apply

Read back the function fingerprint, triggers and both switches. Run the isolated tests again. Make only the separately approved single test send at the verified Fitzgerald practice home, read the Breezeway task back, then delete that test task immediately and confirm its removal. Do not delete the home, ticket history or any existing record.
