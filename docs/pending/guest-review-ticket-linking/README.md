# Guest-review Ticket linking

Approval: **Approved: apply guest-review-ticket-linking**. Staged only.

Uses the existing routine save and review/Ticket records. Responded and No maintenance item save independently. Closure requires both saved milestones. Ticket creation derives the home from the review, creates Maintenance: standard with creator ownership, links both ways and records Created from a guest review in one transaction. Replay returns the existing Ticket. Cancel goes back to the review. Existing routine saves are preserved byte-for-byte outside the explicit new operations.

No existing rows, schedules, recipients, permission assignments, notices or emails are changed or backfilled. Normal Ticket events retain their existing delivery rules when staff later create real Tickets. No outbound task is sent by the transaction. Preflight must match captured authority/definition/indexes; apply atomically only after approval. Undo restores the captured save and removes only the new guard, retaining all records and history. Isolated tests exercise save, close, retry, mismatched homes and history rollback. Browser saves await approved application; preview refuses missing support.


## Dec 14 application
Emily approved the named package. Applied as 0418 after current live preflight. Readback recorded in docs/dec14-approved-work.md. No publishing or new external sends.
