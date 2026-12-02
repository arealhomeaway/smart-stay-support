# team-profiles (Help Ticket #48)

Staged Dec 2, 2026. Not applied. Apply only after the exact words: `Approved: apply team-profiles`.

## What changes

- Adds one optional `preferred_contact_method` field to each existing team profile.
- Only `email` and `phone` are accepted; blank remains no preference.
- The existing My account save sets the signed-in person's own choice. Work email remains the existing sign-in email and Phone remains the existing phone field.
- The existing homeowner My Team card shows the assigned person's saved work email, phone and preference. No new profile, contact or notification path is created.

## Files

- `00-preflight.sql`: requires the existing profiles table and confirms the field is absent.
- `01-apply.sql`: one nullable checked field; no existing value changes.
- `99-undo.sql`: marks the field retired for new presentation while retaining all saved choices.
- `CHECKSUMS`: SHA-256 for the SQL files and this README.

## Practice

`src/lib/__tests__/team-profiles-sql.test.ts` runs the exact preflight, apply and undo on an isolated PGlite copy. It covers both choices, blank, an invalid-choice refusal and history-preserving undo.

No live database change, help ticket update, email or publish is part of staging. Ticket #48 stays open until this package is applied and the signed-in save is verified.
