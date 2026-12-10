-- A permanent property deletion cannot be reversed by a safe UPDATE.
-- Before application export and verify a complete row-level backup of the canonical deletion scope.
-- If rollback is needed before COMMIT, ROLLBACK restores all rows and the Help link/history.
-- After COMMIT, use only that reviewed backup restoration; never recreate the home with new IDs.
-- No destructive or speculative restoration statements are included.
SELECT 'Permanent deletion requires the verified pre-deletion backup for restoration.' AS restore_requirement;