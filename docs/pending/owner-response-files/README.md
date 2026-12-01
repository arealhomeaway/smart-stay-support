# owner-response-files

Staged Dec 1, 2026. Not applied. Apply only after the exact words: `Approved: apply owner-response-files`.

## What changes

- Staff can include up to ten newly uploaded, owner-shared photos or files with written feedback on an owner-completed Opportunity.
- The existing `owner_request_messages` history stores the document IDs on the staff feedback message. No new conversation, work item or file store is created.
- The existing completion review keeps its five-argument call as a compatibility wrapper. The six-argument implementation is the single canonical write; both execute in one transaction.
- Files must be stored, owner-shared, uploaded by the calling staff member, belong to the same home and demo scope, and not already belong to another Opportunity. The action links them to the completed Opportunity and its homeowner.
- Written feedback is required when files are attached. Existing notes, follow-up Tasks, notifications, owner hours and completion history keep their current behavior.
- The existing owner conversation resolves display names only after the caller reads the messages under their own permissions. View and Download use the existing short-lived signed file links.

## Files

- `00-preflight.sql`: exact current function hash and absence checks.
- `01-apply.sql`: additive message field, file-aware canonical review action and compatibility wrapper.
- `99-undo.sql`: restores the captured five-argument function and revokes the new file-aware call. It preserves all messages, file links and history.
- `CHECKSUMS`: SHA-256 for the SQL files and this README.

## Practice

`src/lib/__tests__/owner-response-files-sql.test.ts` runs the exact preflight, apply and undo on an isolated PGlite copy. It covers a two-file staff response, view-ready message IDs and document links, feedback required with files, wrong-home/wrong-uploader refusal, the old five-argument call, and history-preserving undo.

No live database change, help ticket update, email or publish is part of staging.
