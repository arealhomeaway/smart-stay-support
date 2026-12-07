# Inspection review creation

Approval: `Approved: apply operations-inspection-reviews`. Not applied.

Extends the existing mirror-trigger review branch from Maintenance to Maintenance and Inspection. Reuses routine_controls kind maintenance_review and bz_maint:<work-order UUID> identity, completion and history. Department from the linked mirror classifies inspection rows; no second review table or ticket is created. The existing bridge switch, start line, verified-home, New House exclusion, unique keys and existing 24-hour review deadline remain unchanged. No mirror replay, seed/backfill, schedule, outbound call or flag change in this package.

Preflight compares exact captured function and ACL. Apply up.sql in one transaction after exact approval; read back definition and ACL, audit approval. Undo reinstalls captured function. Existing reviews/history stay.

Practice: operations-inspection-review-sql.test.ts. The inspection due-date window is Not set in the supplied standards; this package preserves the canonical review deadline rather than inventing a new inspection policy.
