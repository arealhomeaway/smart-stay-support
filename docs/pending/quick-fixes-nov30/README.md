# quick-fixes-nov30 (Help #85)

Makes the "Is this a repeat issue at this home?" answer optional when recording a guest review
(a 5-star review with no issue). A given answer must still be "no" or "yes". Only that one line of
`public.record_routine_check(jsonb)` changes; everything else is the live definition captured Nov 30 2026.

- apply_record_routine_check.sql: the change
- undo_record_routine_check.sql: the exact live definition before the change
- Practice: src/lib/__tests__/record-routine-sql.test.ts ("practice: docs/pending/quick-fixes-nov30 ...")

Applied Nov 30, 2026 as migration 0391 after `Approved: apply quick-fixes-nov30`. Undo: run undo_record_routine_check.sql.
