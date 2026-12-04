# Team B New ticket: creator ownership

Spec (New ticket): tickets made on the Team B New ticket form are owned by the person who made it.
Today the routing trigger `auto_assign_ticket` always replaces the owner, so these tickets route by the time.

- `up.sql`: adds one early return when the caller is the creator and set themself as owner with assignment_source `creator`. Only the Team B New ticket form sets that value. Record work, email, Breezeway and Notion paths are unchanged.
- `undo.sql`: the exact captured live definition.
- Preflight: `select md5(pg_get_functiondef('public.auto_assign_ticket()'::regprocedure))` must match the checksum of the captured body before apply.
- Apply only after: `Approved: apply operations-team-b-creator-owner`.
