# owner-step-holds (Help Ticket #36)

Applied Dec 2, 2026 as migration 0395 after approval. The completion check runs with definer rights so staff completions can read the locked helper.

## What changes
- Optional "Holds these steps" on an owner touchpoint step in a plan (a step with an owner dependency, homeowner approval or an Active Owner card). Default is empty, so nothing changes and owner work never blocks.
- A held step on a home shows "Waiting on owner: <touchpoint>" and cannot be marked complete until the touchpoint is done (Task complete, homeowner approved, or its Opportunity completed by the owner).
- The existing Authorised exception (exception reason on the Task) releases the hold. Leaders keep their current exception access; the Project Manager may record one only on a held step, through the same existing save.
- Holds live on the plan step, so every home using that plan follows it. Nothing is copied per home.
- Existing completed Tasks are untouched; only a new completion is checked. Bulk complete of a selection that includes a held step will stop with the Waiting on owner message.

## Files
- `00-preflight.sql`: absence checks and the existing exception fields.
- `01-apply.sql`: column, validation trigger, hold rule, completion guard, read function.
- `99-undo.sql`: removes the rule; saved holds stay on record marked retired, exception reasons and audit stay.
- `CHECKSUMS`: SHA-256 for the files.

## Practice
`src/lib/__tests__/owner-step-holds-sql.test.ts` runs preflight, apply and undo on an isolated PGlite copy.
