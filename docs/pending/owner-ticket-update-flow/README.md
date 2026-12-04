# Homeowner ticket update flow (Dec 4)

Purpose: homeowners get one email per ticket, only after a coordinator approves the update.

- `up.sql` replaces two functions with `CREATE OR REPLACE` (owner and grants kept):
  - `public.notify_owner_of_ticket()`: an ordinary new ticket and a ticket closing no longer create a homeowner alert or email. Right now (P1) urgent alerts are unchanged.
  - `public.save_ticket_owner_update(...)`: the first approved update on a ticket (revision 1) adds one `ticket_update_ready` alert per live, included, non-demo program, emailed through the existing owner email path when the program's email is on. Later edits send nothing.
- `undo.sql` is the exact pair of live definitions captured Dec 4, 2026 (also in `live-capture/`).
- Not touched: cards (`sync_ticket_opportunities`), demo guard, digest hold, P1 alerts, Breezeway, SLA, routing.

## Preflight
1. `sha256sum -c CHECKSUMS` in this folder.
2. Live md5 of `pg_get_functiondef('public.notify_owner_of_ticket'::regproc)` = `a65a7f3170fd6d497728df0589eaa1e0`.
3. Live md5 of `pg_get_functiondef('public.save_ticket_owner_update'::regproc)` = `6f79a903399bedfdb6324679da0bc2ef`.
4. Apply only after exactly `Approved: apply owner-ticket-update-flow`.

## After apply
Read back both fingerprints and ACLs (`postgres`, `service_role` execute only). Confirm no owner alert rows were created by the apply.
