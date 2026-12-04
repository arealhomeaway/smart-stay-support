# Applied after exact approval

Approval: `Approved: apply operations-arrival-team-a-visibility`.

Applied as `drizzle/migrations/0404_operations_arrival_team_a_visibility.sql` to the shared live database. One transactional approval audit: `operations_arrival_team_a_visibility_applied`, approving Admin actor. Original staged files, checksums and exact undo remain untouched.

## Checks before apply

- All six staged files matched `CHECKSUMS.sha256`.
- Captured definitions, execute grants and arrival policy matched the live database; both new functions were absent.
- Arrival counts matched capture: 80 open, 22 complete, 96 cancelled.
- 22 isolated apply, permission and exact-undo tests passed.
- Combined approved preflight, visibility and audit SHA256: `962e666c88e4eb1f264ec3bad2946a03ee37b817fd23aa1638f8cd08a89dec87`.

## Live readback

- Applied migration SHA256: `4bcbe43faf81b3a65be7fa714d542868515af7d9978f83bcf513cc2995c72022`. A line-by-line diff against the three approved source files found four indentation-only differences introduced when submitting the tool input: one helper line, one reader attribute line, one list join line and three audit-value lines. No statement, identifier, value, permission or rule differs; the source files and their checksums were not changed.
- New shared access helper and narrow arrival-list reader exist; authenticated and service role can execute them, with anonymous and public execute revoked.
- The shared arrival reader retains authenticated and service role execute grants. The arrival table policy now uses the same guarded access helper.
- Audit entry recorded at `2026-12-04 05:36:13.809234+00` with the exact approval words and no-assignment, clock, schedule or sending change flags.
- Arrival counts unchanged: 80 open, 22 complete, 96 cancelled.
- Arrival-row fingerprint unchanged: `dd7df2af6770431330555ad4056d4a85`.
- Arrival-ticket owner fingerprint unchanged: `b27db59d35c61789406eda82e74fbf11`.
- Feature-switch fingerprint unchanged: `6b0ee21c64260f9fde93f692eabb4002`.
- Live switch values read after apply: `arrival_checks=true`, `breezeway_bridge=true`, `email_intake=true`, all updated `2026-11-16 12:09:06.911699+00`; `internal_work_orders=false`, updated `2026-11-30 23:34:00.569292+00`.
- The approved SQL has no schedule statements. Agent SQL cannot inspect scheduler internals, so schedule readback is not claimed.
- 69 focused arrival tests passed, including the 22 visibility and exact-undo tests. No full-suite pass is claimed.
- Preview build reported OK at `2026-12-04T05:36:20Z`.

## Signed-in preview

- Signed-in Admin desktop: Routine Work loaded 80 open arrival rows with no load error; one arrival opened with stored four-step progress and booking context; no runtime errors.
- Phone DOM loaded the same 80 rows with no runtime errors. The visual capture was not usable and the page had existing horizontal overflow, so phone visual verification is not claimed and no unrequested layout change was made.
- Real Team A and Team B accounts were not signed in. Team A unclaimed/other-owner access and Team B refusal were verified only by the isolated database permission tests, not by live coordinator sessions.
- No arrival answer, completion, owner, switch or external send was changed.

## Files

- Added the applied migration and snapshot; the migration tool updated the migration journal and regenerated the database types with the new list reader.
- Added this receipt and marked the package applied in `roadmap.md`.
- Published version not checked or changed.
