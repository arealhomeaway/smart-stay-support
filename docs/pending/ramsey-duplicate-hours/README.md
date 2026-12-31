# Applied: Ramsey duplicate hours

Emily approved removing the eight entries she confirmed were repeats, through delegated request umsg_01mb77bd8fe4qvt9dgrfhakapy, Dec 31, 2026. This was explicit data-cleanup approval, not a new self-service permission. No app changes or publishing.

## Applied and checked

Applied at **2026-12-31 23:39:06.958166 UTC** in one transaction with all existing triggers enabled. Eight rows retain their complete contents, owner identity, opportunity connections, links and files. Only archived_at, archived_by and archive_reason were set (the existing guard also rotates review_version and the report cache version). Eight `owner_time_entry_deleted` audit rows keep the prior full rows and archive result, attributed to the staff actor, not impersonating Rachel.

- 72 current entries / 7,340 minutes → 64 / 6,585 minutes: **109.75 hours**, a reduction of 755 minutes (12.58 hours).
- Nov 23: neighborhood research (120 minutes), house notes (20).
- Nov 24: referral list (210), Facebook (90), Instagram (60), FAQ (120), neighborhood (120), greeting/house notes (15).
- All 11 Nov 28 entries remain current and identical. Other November entries (including the mood-board note), Mike's entries and all other records are unchanged.
- The transaction compared hashes of every other Ramsey entry, all saved work and all achievements. All unchanged.
- Zero Ramsey notices/emails created; no chat message created. No notification/email writers called. No delivery settings changed.
- Practice applied and restored the eight rows with all guards active, then intentionally raised to roll everything back: 64 / 6,585 after apply, 72 / 7,340 after restore. No guard disabled, role widened or permanent rule changed.
- Published Home, as Rachel: 64 entries, 109.8 hrs logged (one-decimal screen rounding), all eight repeats absent; Nov 28 records kept.
- Published My History, as Rachel: 109.8 hours, repeat descriptions absent, Nov 28 records and mood-board note kept.
- Built the same yearly report reader privately using Rachel's authenticated read-only client, with all writes blocked, avoiding the download's normal wording-use audit. CSV has 64 activity rows and total 109.75. PDF has total 109.75, the Nov 28 entries and both previously restored Google document links. The eight repeat descriptions are absent. This was a private file check, not pressing the published download controls.

## Files and recovery

`preflight.sql`: read-only count/target checks. `apply.sql`: exact-ID archival plus audit, with transactional checks. `practice.sql`: apply and restore, always rolls back. `restore.sql`: ready only if Emily or the homeowner asks to recover the eight, never run as automatic undo. Prior rows and evidence are retained in the database and audit. No other home's records are touched.
