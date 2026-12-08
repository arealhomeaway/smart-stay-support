-- Isolated-clone practice checklist. Never run this fixture script against live records.
-- Required isolated sequence: create synthetic owner/co-owner/staff/other-owner identities,
-- synthetic real/demo homes, then execute preflight.sql, up.sql, the assertions below and undo.sql.
-- The application-focused tests are in src/lib/__tests__/active-owner-year-round.test.ts.
-- This checklist is deliberately not represented as a completed isolated practice.

-- After isolated apply, assert:
-- 1. Exactly three synthetic essentials-list Tasks are open and no completed_at is set.
-- 2. Exactly three appliance verifications are pending and their cards remain locked.
-- 3. N10 accepts only a month with guest feedback; A14 only an ended real stay; A66 a started month.
-- 4. A duplicate current month/stay is refused; editing the same entry does not collide with itself.
-- 5. A December 27 entry saved January 4 remains in December's year; zero-time saves retain work_date.
-- 6. Editing a timed entry to zero archives the previous minutes and creates no phantom second entry.
-- 7. A co-owner may read/save; an unrelated owner and ordinary staff preview are refused.
-- 8. Work orders contain no guest/staff/private-note/pay fields; linked Ticket/order rows dedupe by ID.
-- 9. Stay rows distinguish unmatched, cleaner-complete and ARHA-reviewed; shared files require document access.
--10. Undo refuses after any real activity and otherwise restores every captured definition and lock state.

SELECT 'Use the isolated fixture assertions above before treating this package as practice-complete.' AS practice_status;
