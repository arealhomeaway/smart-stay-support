# Homeowner Delete on hours (Emily, Dec 14)
Adds `owner_delete_time_entry`: any active program member (primary or co-owner) deletes any current
hours entry in the program, including staff-entered entries and entries on finished cards. Delete
archives the entry and all its earlier versions (reason "Deleted by homeowner") with one audit row.
Nothing is removed from the database; no owner notice, chat line or email is created.
Preflight: preflight.sql (read-only live state and untouched Cassidy/test-program fingerprints).
Apply: apply.sql. Undo: apply.undo.sql (drops the action; archived rows stay archived).
Practice: run inside a rolled-back transaction as the test homeowner (see practice-results.md).
