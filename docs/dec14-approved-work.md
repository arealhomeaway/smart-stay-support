# Approved work, Dec 14

Checked source, binding decisions, live definitions and records, isolated PostgreSQL practice, and the running preview. Published code was not changed or validated.

| Request | Status | Evidence |
|---|---|---|
| outlook-conversation-dedupe | Built as written | Applied 0417; service-only receipts and creator installed. Native two-connection contention and replay practice passed. Existing duplicate requests unchanged. |
| guest-review-ticket-linking | Built as written (database application) | Applied 0418 against exact captured routine hash; milestone, Ticket link, rollback and replay practice passed. Real guest-review browser save not performed. |
| onboarding-owner-target | Built as written (database application) | Applied 0419 against exact creator hash. Active, Standard, unclassified and authority/undo tests passed. Existing plans unchanged. |
| ao-module-sync | Built as written | Exactly Fern Avenue and Daniel Court now include active_owner; one history each and one audit. No program or card release. |
| ao-transparent-files | Built as written | Applied 0420 after four-file and A26 live preflight. Three home files shared; Fern's unrelated SOP archived/internal. Daniel A26 awaiting-owner/open. Desktop and phone read-only preview shows its floor-plan file; View opens a valid PDF. No homeowner saves. |
| Hide two marked test homes | Built as written | Both named demo properties archived; draft demo program archived. All retained records kept. Old test user's temporary Admin/Onboarding role count zero. |
| Cleaning coverage | Partly | Applied 0421 after named approval: vacancy review and match wake-up installed; seven focused tests passed. Preview safeguards retained. Automatic matching/import and activation remain unfinished; no backfill or schedule changes. |
| Homeowner hours Delete | Built as written | Applied 0422 after exact approval. Signed-in desktop/phone edit and Delete, current-only My history, staff-entered and completed-card cases passed on the demo home. Nine synthetic versions archived; five Delete audits; zero notices/emails; Cassidy untouched. full regression 5,407 pass, 5 skip, 0 fail. |
| Trace deletion | Built as written | Applied exact guarded transaction after named approval, private backup and copy rehearsal. Target, Tasks and work items removed; Help #88 retained/new/unlinked with one note; distinct Tracey Jo Rd retained; deletion audit 1. |
| Fitzgerald Breezeway test | Not run | No new external send authorized. Proposed test validates exact one-work-order creation, property, assignment, date and readback for Team B. It is not needed for these five database packages or to investigate inbound cleaning. |

## Home file result
- 1464 Buckland Ct: Pre Work Assessment.pdf shared.
- 3361 E 153rd St S: Window Covering Instructions.pdf and Window Treatment Pick List.xlsx shared.
- Fern Avenue: ARHA_Verified_SOP_Export_Index.docx archived; still internal, not shown to the homeowner.
- Daniel Court: A26 opened and existing Floor Plans V1.pdf displays/opens.

Owner notification count stayed 390 immediately across the approved sharing/module/card changes. The existing 15:00 scheduled pass later added 19 unrelated weekly-hours/update rows (six each ao_hours_report, ao_hours_report_portal and ao_hours_email, plus one owner_update); none are card-release or file-sharing notices. Nothing was published or sent to Breezeway. Regular scheduled operations remain unchanged; unrelated scheduled emails were not stopped.

## Cleaning limits
The live departure_review_live_homes setting was absent. Completed vacancy clean examples now include 2608 SE 38th St and 2817 Hazel Hollow; neither has reservation evidence. ARHA Vacancy Cleaning must receive its own review, with null guest/stay identity. Pool service and gift tasks remain non-cleaning.

The staged package retains the existing real-home enablement/start-line rule and no-backfill behavior. Automatic matching still has no scheduled caller. Connecting a bounded, forward-only import/matching pass, preserving source finish-time provenance and atomically preserving manual matches remain required before calling overall coverage complete. The package does not silently turn on real cleaning reviews.

## Trace backup and rehearsal
Private records are under /mnt/documents/.lovable/trace-backup-dec14; no external upload. Roots: property 1, project 1, Tasks 144, work_items 144, Task stage history 144, project events 1, staff notices 2. Help #88 (1 row, no prior events) and two audit rows are retained backup context. The distinct live Tracey Jo Rd home is also captured for unchanged readback. All public root counts and relevant FK descendant counts were checked.

The rehearsal uses captured full column shapes and canonical deletion bodies, relevant real foreign keys and a reproduced Task-delete/work-item movement effect. Authorization helpers are isolated; it is not a complete production-trigger clone. After exact approval and repeated four-true preflight, the canonical live transaction succeeded. Readback confirms target/Tasks/work_items zero, Help #88 status new with one note and null property link, the distinct live home retained, and one permanent deletion audit.

## Existing files changed this turn
- src/lib/breezeway-workorders.ts: adds one browser-safe mirror pruning rule; housekeeping evidence is never pruned as absent current work.
- src/lib/breezeway-workorders.server.ts: before, capped reads or failed upserts could be followed by cleanup, including cleaning evidence; now errors/incomplete reads refuse cleanup and housekeeping records stay.
- src/lib/departure-matching.server.ts: before, read/upsert/event failures were ignored and a saved match never rechecked its review; now failures surface and matched results call the existing gated creator. No new caller or history run added.
- src/lib/departure-matching.functions.ts: before, manual-link read/event/creator failures could return success; now failures surface. Existing separate manual write sequence remains; atomic RPC is still needed.
- roadmap.md: current approvals, application receipts, test hiding, cleaning scope and pending checks.
- package.json and generated lockfile: required dependency update only.
- Approved-package READMEs: application/readback receipts appended; SQL bodies retained.
- Platform-generated migration journal/snapshots/types: generated by approved migration tools, not edited manually.

New tests cover transparent file sharing, cleaning mirror retention, review recheck errors and vacancy/gate/undo behavior. Full-suite results are reported only after the run ends; focused practice passed. No claim of publish readiness.

## Current verification
Dec 14 focused approved-feature checks: 29 passed, zero failed. Cleaning/file-sharing practice: 30 passed across five files, then all six new SQL/helper regression files: 18 passed, zero failed. Latest automatic build/typecheck: build OK after final edits. Full regression finished with 5,396 passed, five skipped, zero failures across 5,401 tests/593 files in 22m46s. It started before the later cleaning/file-sharing tests were added; those rules passed separately after their final edits, including seven cleaning tests after 0421 application. This is not a full-suite claim for the later-added tests. Root AGENTS.md is above its allowed budget, so no new architecture note was appended or user-authored rule removed.
