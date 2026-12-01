# owner-send-title

Lets staff choose the homeowner-facing card title when sending a Task to the homeowner.
- 01-apply.sql: new caller-authenticated `send_task_to_owner_item_titled(task, note, respond_by, title)`. It sets a
  transaction-local title and calls the existing `send_task_to_owner_item`, which now reads that title (else the Task title).
  All existing checks (who may send, locks, demo, completion, audit) are unchanged and run once.
- 00-preflight.sql: the existing function must exist with the expected signature and the new one must not.
- 99-undo.sql: restores the exact current definition and drops the wrapper.
Until applied, a changed title is refused with "A custom title is not available yet."; an unchanged title sends as today.
Apply only on "Approved: apply owner-send-title".
