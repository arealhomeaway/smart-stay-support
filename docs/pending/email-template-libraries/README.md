# Department email template boundaries

Applied Nov 30, 2026 as migration 0390 after `Approved: apply email-template-libraries`. Undo: apply.undo.sql.

The app now filters and checks department access in its template library functions. The live database still has broad staff reads; the staged restrictive policies are needed to enforce that same boundary for direct database access. No template rows, emails, schedules, switches, task links or existing authorization functions change.

Onboarding reads: Onboarding accounts, Directors and Admin. Editing: Directors and Admin. Operations reads: Operations coordinators, Supervisors, Directors and Admin. Editing retains the existing leadership authorization, narrowed to the matching department. Shared leadership may access both distinct libraries; no template belongs to both.

## Preflight and application
1. Verify SHA256SUMS and run preflight.sql read-only. Unknown or mixed template contexts require a decision; do not guess or reclassify rows.
2. Save the current template rows and policies before applying. Check that the four new policy names and helper function do not already exist.
3. Apply apply.sql byte-for-byte through the migration tool only after authorization.
4. Check both departments with real caller sessions and compare template rows with the preflight capture. No rows should change.
5. Record the approved change through the established audit path.

## Undo and isolated practice
Run apply.undo.sql to remove only this package's four restrictive policies and helper. Existing grants, policies and template data remain byte-exact. The isolated SQL test exercises actual SELECT/UPDATE RLS as each role, mixed-context refusal, application and undo. Test output is recorded in verification.md.

Stages are read from existing onboarding plan-step email-template links; unlinked templates are labeled No stage linked. No new stage names or workflow changes are invented.