# Operations rebuild, Home/Team B and Routine Work passes

## Checked

- Read the full uploaded PDF, decision register, both existing specs, system map and the HTML mockup investigation.
- Live database: current `auto_assign_ticket`, arrival reader, step saver and completion definitions; ticket/routine/departure review columns. No database write performed.
- Signed-in preview: requester's Admin account, desktop and 390 px phone. Home loads without the photo; Team B filters, table, quick-note entry/cancel and existing ticket drawer open; Team A remains reachable. No live claim, note save, closure, reassignment or send performed. Coordinator identity is not verified.
- Focused regression tests: 27 passed, none failed. Harness latest check before final refinements: build OK. Whole-suite baseline stopped at the 600-second limit before completion; whole-suite after-check not completed. No manual build or typecheck run because the platform performs them.
- Published version not checked or changed.

## Delivered in this pass

Compact staff Home retains My work, Take one and Hand off, now with property, work type and description context. The invalid unclaimed-work filter was corrected. Live-work projection excludes held, archived, demo, old backlog and onboarding-home work without changing any records.

Team B now opens on Maintenance with five tabs, four due filters and one nine-column table including existing routine/departure reviews. Tab counts use the same filtered, grouped population as displayed rows. Review rows open their existing review workflows; tickets open the existing shared TicketWorkspace. Team A keeps its existing page and is separately reachable in the menu.

## Important unfinished behavior

Team B automatic assignment is still live as before. No change to that rule has been applied or staged in this pass. Existing owners have not been cleared. Claim still uses the existing guarded claim path and existing history wording; atomic group claiming and the spec's exact history remain unfinished. Existing ticket drawer and New ticket form have not been rebuilt. No new Breezeway write is enabled. Routine/arrival four-step workflow, guest reviews, leads, shift handoff, claims, Oversight, team coverage, standards and page guides remain unfinished.

Many November rows are real open live records, not old backlog: excluding pre-go-live/held records does not silently close genuine overdue work. Resolving those records requires the approved accurate closure workflow, not cosmetic hiding.

## Existing files modified

| File | Before | Now |
| --- | --- | --- |
| docs/decision-register.md | Previous named conflicting rules | Appended explicit approved spec overrides, preserving unnamed rules |
| roadmap.md | Awaiting decisions | Decisions recorded; remaining implementation stays open |
| src/routes/_authenticated/dashboard.tsx | Large staff photo; malformed unclaimed owner filter | Compact staff greeting in Central time; corrected filter; demo readiness guard |
| src/components/home/CoordinatorHome.tsx | Title and property only | Work type and description shown as context |
| src/lib/coordinator-home.ts | Older personal filtering | Shared live Operations projection added |
| src/routes/_authenticated/team-queue.tsx | One stacked board for both teams | Team B renders replacement; Team A original remains; metadata updated |
| src/lib/shell-nav.ts | One Team Queue menu item | Separate Team A and Team B entry points |
| src/components/AppShell.tsx | Existing shell everywhere | Existing shell retained; mockup tokens scoped to Home and Team B |
| src/components/operations/TeamBReviewRows.tsx | Review population omitted lifecycle/backlog checks | Excludes onboarding/old backlog; includes owner/property/date projection |
| src/lib/team-b-view.ts | Minimal review display type | Optional owner/property/date fields for shared table |
| src/components/queue/TicketTable.tsx | Always shows group header | Optional flat mode for the mockup table |
| src/styles.css | Existing portal colors | Scoped semantic Operations mockup tokens; other portal colors retained |

New source files: operations-queue.ts, operations-queue.test.ts, TeamBQueue.tsx and useOperationsQueue.ts. These project records preserve canonical Tickets/reviews instead of introducing a duplicate database.

## Spec acceptance table

Partly means not done. No item implies a live workflow change or publication.

| # | Item | Result | Reason |
| --- | --- | --- | --- |
| 1 | Top bar | Not built | Existing shell retained |
| 2 | Shift-end banner | Not built | Existing behavior retained |
| 3 | Grouped menu and badges | Partly | Team A/B separate entry points only |
| 4 | Every portal page guide and report | Not built | Read-only inventory researched; no guide implementation |
| 5 | Routine Work four cards | Partly | Replacement four-card screen; arrivals selected, touchbase/survey unchanged; Guest reviews opens new list. Arrival list waits for Team A read package |
| 6 | Arrival list | Partly | Four-step chips, Central dates, Same-day and closed check-in-day retention; Admin 80 real rows verified. Team A all-open visibility/booking read projection still pending per Emily's Dec 4 answer |
| 7 | Four-step arrival check | Partly | Four saved boxes/shared page and drawer; canonical close/history/recheck release applied as 0403 after exact approval. Real guest closure not performed; Playbook and per-stay guidebook/lock facts missing |
| 8 | Guest review two-step workflow | Partly | New newest-first list/count and seven-day closed retention; exact review opens existing routine form. Two-step save/close and review-detail replacement pending |
| 9 | Linked review ticket creation | Not built | Existing workflow retained |
| 10 | New email leads | Not built | Existing workflow retained |
| 11 | Options sent and two-day follow-up | Not built | Existing workflow retained |
| 12 | Team B five tabs, matching counts | Built as written | One shared displayed/grouped population; Maintenance default |
| 13 | Team B four filters | Built as written | Today/late, current week, next week, Closed |
| 14 | Nine-column Team B table | Partly | Single table and tokens delivered; review actions/ownership completeness pending |
| 15 | Claim and exact history | Partly | Existing claim path retained; not live-save verified |
| 16 | Team B auto-assignment off | Not built | Requires staged database change; no live rule changed |
| 17 | Quick note | Partly | Open/type/cancel checked; no live save performed |
| 18 | Reported issues roll-up | Partly | Shared grouped counts and issue display; group ownership/history unfinished |
| 19 | Ticket panel | Not built | Existing shared panel opens; not rebuilt |
| 20 | Ticket actions | Not built | Existing actions retained |
| 21 | Confirmed Breezeway creation | Not built | No send enabled or performed |
| 22 | Updates newest first with names | Not built | Existing panel retained |
| 23 | Six-type New ticket | Not built | Existing form retained |
| 24 | New ticket with Breezeway send | Not built | Existing form retained |
| 25 | Immediate one-tap shift handoff | Not built | Existing acceptance path retained |
| 26 | Claims list | Not built | Existing workflow retained |
| 27 | Oversight replacement | Not built | Existing page retained |
| 28 | Accurate bulk on-time arrival closure | Not built | Retained unchanged accurate late/missed capture; retrospective on-time correction needs explicit treatment, not relabeling |
| 29 | Onboarding diagnostic | Not built | Existing page retained |
| 30 | All open tickets and bulk actions | Not built | Existing page retained |
| 31 | Team & coverage | Not built | Existing page retained |
| 32 | Guest-ready standards | Not built | Existing page retained |
| 33 | All action messages | Partly | Queue messages added; other pages pending |
| 34 | Appearance and phone | Partly | Home/Team B tokens and phone no-overflow verified; shell/panel/other pages pending |
| 35 | Preserve unnamed pages and Team A | Partly | Team A reachability checked; whole-app preservation suite incomplete |
| 36 | Regression and all-page acceptance | Not built | Focused 27 tests pass; full suite/all-page checks incomplete |
| Home | Simplify Home too | Partly | Photo removed and context added; genuine overdue rows retained; coordinator central flow not yet verified |

## Remaining work

Continue the remaining spec pages and shared frame. Stage all canonical database behavior changes with captured live definitions, exact ACL-preserving undo, preflight, isolated practice and checksums. Then verify real save/readback flows in authorized test records, the whole suite and every named desktop/phone page. `operations-arrival-four-steps` was applied as 0403 after exact approval. Team A list/read projection and missing per-stay facts remain separate work. No publishing.

## Routine Work continuation checked

Code, live function definitions/ACLs and arrival SELECT policies, and signed-in Admin preview were checked. Published version was not checked or changed. Desktop and 390 px phone show 80 real arrival rows, four boxes, working Back to Routine Work and the unchanged guest touchbase overlay. Close stays disabled until the staged marker is installed. No live checkbox, note, claim, close or external send was performed. Loaded-clean/maintenance screens were checked; no page errors or document overflow.

61 focused tests pass. Twelve isolated tests practice the exact live function substitutions, four required answers, changed-answer history, real result timing, wrong-owner/anonymous refusal, latest-clean reminder release and exact definition/ACL undo retaining answers/history. The platform's latest check is build OK. Full-suite result is recorded below when finished.

### Existing files modified in this continuation

| File | Before | Now |
| --- | --- | --- |
| src/routes/_authenticated/routines.tsx | Stacked arrivals, blocks, extension, late/today/upcoming/history and maintenance sections | Four-card Team A page, selected arrival list, nested arrival page outlet. Existing extra routines retained at shell-linked search views |
| src/components/routines/ArrivalChecksSection.tsx | Five-step progress, Take/Open full ticket | Four-step chips, booking/check-in context, dedicated Open; independent property/ticket lookups without nonexistent joins |
| src/components/tickets/ArrivalCheckPanel.tsx | Local checkbox state, five sections and silent save failures | Four shared stored answers, visible failed saves, history-aware Guest informed, readiness-gated canonical close |
| src/lib/arrival-check.ts | Five-step progress | Four canonical step keys; Central relative check-in and booking labels |
| src/lib/__tests__/arrival-check.test.ts | Five-step rule assertion | Approved four-step rule, asserting legacy home never adds a fifth answer |
| src/lib/__tests__/shell-nav.test.ts | Existing department trails | Adds arrival-to-Routine Work return context check |
| src/lib/shell-nav.ts | Team A/B entries, no arrival page breadcrumb | Routine Work entry and shared arrival return trail; retained After-stay blocks and Extension check-ins links |
| src/components/AppShell.tsx | Mockup tokens on Home/Team B | Same tokens on Routine Work and arrival pages, routine icon |
| src/components/tickets/AGENTS.md | Existing checklist rules | Shared arrival read/closure rule added; root guide unchanged |
| roadmap.md | Arrival implementation outstanding | Four-step page/list milestone and staged approval blocker recorded |
| docs/operations-rebuild-status.md | First-pass report | This continuation, modified-file list and updated spec rows |

New source: `arrival-workspace.ts`, `routines.$ticketId.tsx`, `arrival-four-steps-sql.test.ts`, its isolated fixture, and the staged `operations-arrival-four-steps` package. Generated route tree updated automatically.

### Explicit deviations and unfinished items

- The two retained extra routine links are not in the mockup menu; retained to keep the approved After-stay blocks and Extension check-ins reachable, without stacking their old sections on the new page. Final menu arrangement remains Partly.
- Guest reviews is still the existing panel, not the two-step replacement. Guest touchbase and Guest surveys are unchanged as requested.
- The arrival Playbook link is not delivered. No live code/battery value or per-stay guidebook was found in checked arrival records; unknown connection is reported, never fabricated. The home's existing Guidebook link is the fallback.
- Coordinator SELECT access remains the existing own/completed-check rule and reservation SELECT is Admin-only; no silent policy widening. The Admin rendering check is not a coordinator visibility verification.
- Closure, new history, and automatic reminder clearing were applied as 0403 after exact approval. Close remains disabled until all four stored answers are true.
- Old arrival dates remain real open work; not silently hidden or closed.

Retained After-stay blocks and Extension check-ins shell links and Guest reviews overlay were opened in the signed-in preview. Final live function fingerprints match the captured preflight; the new closer remains absent. No live rule applied.

## Full-suite result, this continuation

Full run finished: **5,204 passed, 5 skipped, 11 failed**, 561 files, 418 seconds. This run began before the final two additional arrival tests and navigation refinement. No tests were weakened. Failures: receipt/history timing (1), older Routine Work button assertion (1), older role-menu expectations (3), Admin menu expectations (2), older grouped-menu expectations (2), protected automation switch Admin expectation (1), priority-code source scan (1). The older menu/button expectations conflict with the approved replacement; unrelated prior failures were not silently changed. Full-suite acceptance remains **Not built**, not a clean regression claim. Final focused run: **61 passed, 0 failed**. Latest platform preview check: **build OK**.

Remaining rebuild pages, Team A arrival access, exact Playbook/per-stay facts, live save/readback verification and full-suite reconciliation are still open. The arrival package was applied after `Approved: apply operations-arrival-four-steps`; nothing published.

## Approved arrival apply, Dec 4

Checked code, live functions/ACLs and signed-in Admin desktop/390 px preview. Published version not checked or changed. Checksums passed; all 12 isolated apply/undo tests passed before apply; final 28 focused checks passed. Applied as `0403_operations_arrival_four_steps.sql` with approval audit in the same transaction. All five function bodies match approved SQL tokens; formatting and comments differ only. Existing arrival snapshot, ticket-owner snapshot and feature-switch snapshot are byte-fingerprint identical before/after; counts remain 80 open, 22 complete, 96 cancelled. No schedule statements were submitted; scheduler internals cannot be inspected through agent SQL, so no live schedule readback claim is made.

Signed-in arrival Open link shows four boxes and the authenticated reader returns `four_steps_enabled=true`; unchecked real arrival correctly keeps Close disabled. Phone has no document overflow or runtime errors. No real arrival answers were changed, no guest completion was performed, and no outbound send occurred. Latest preview check is build OK. Team A visibility answer recorded for the next separate staged access package; existing read policies remain unchanged.

Existing files modified in this approval turn: `roadmap.md` records applied milestone and Team A task; this report replaces pending-apply claims with verified results; generated migration journal/snapshot and generated client types were updated by the migration tool only. New files: migration 0403 and the applied-package receipt. No presentation or business logic outside the approved SQL was changed.

## Team A visibility package and Guest reviews continuation, Dec 4

Checked code, live arrival reader/policies/ACLs and functional-role membership definitions, and signed-in Admin desktop/390 px preview. Published version not checked or changed. No migration applied, no assignments changed, no guest response/save/close made and no external sends.

Staged `operations-arrival-team-a-visibility`: exact captured reader/ACL/policy undo, helper-definition/ACL/policy preflight, one caller-bound read rule for active Team A roles and existing arrival leadership, narrow booking list, shared reader with exact Guest informed references, unchanged Admin-only reservation-table policy, existing test-only table exception retained, transactional approval audit and checksums. New read functions remain absent live and reader hash/policy remain captured-exact. Team B's former own/completed arrival table visibility is removed by the proposed policy, as explicitly requested; saved owners/history are not changed. Undo restores that previous policy exactly.

The frontend now uses the staged list instead of direct reservation/own-ticket reads; until apply it visibly reports unavailable and does not invent a zero count. A separately approved live Team A/Team B sign-in and read test remains required after applying the package.

Guest reviews continuation: 55 real review rows, 28 open in the shared Routine Work count; newest first and existing completed/cancelled reviews retained for fewer than seven days after close. Real review Open selects the exact review in the canonical routine response form; cancelling/Close returns to the list. Existing writes are retained, not a new fake two-step workflow. The spec's two independently persisted milestones, close gate, explicit No maintenance item and review-to-ticket transaction remain unfinished. Open on closed rows is also not delivered in this first pass. Existing 14-day/known-publish-date eligibility is retained for open work; no retroactive review automation introduced.

Signed-in desktop and phone list/screenshots verified, shell Back visible after closing the panel; fresh phone form spans 390 px with no internal overflow, and Back returns to Routine Work. Existing Home and Team B filters remain reachable with no runtime errors. No guest write verification performed. Final focused checks: **82 passed, 0 failed**, including **22 isolated Team A apply/undo checks**. Platform preview check is build OK; no manual typecheck/build run. Full-suite reconciliation remains open until its results are recorded.

### Existing files modified

| File | Before | Now |
| --- | --- | --- |
| src/lib/arrival-workspace.ts | Separate progress/own-ticket notes after reader | Progress from canonical reader; staged caller-authenticated list; staged reference projection removes second own-ticket gate |
| src/components/routines/ArrivalChecksSection.tsx | Direct check/ticket/property/reservation lookups | One staged Team A list read with explicit failure state |
| src/components/tickets/AGENTS.md | Shared four-step rule | Documents one canonical read path without second own-ticket gate |
| src/components/routines/RecordRoutinePanel.tsx | Opens category only | Optional exact review selection; existing saves invalidate shared review list/count |
| src/routes/_authenticated/routines.tsx | Independent review count and category overlay | Shared review list/count and dedicated Guest reviews entry; failed arrival read says Unavailable |
| src/lib/shell-nav.ts | Arrival default under Routine Work | Guest reviews named in the same shell trail |
| src/lib/__tests__/shell-nav.test.ts | Arrival return test | Guest reviews return test added |
| roadmap.md | Visibility and next page outstanding | Staged package and first review-list milestone; exact remaining blockers |
| docs/operations-rebuild-status.md | Previous pass | Current acceptance rows, verification and explicit deviations |

New source: `operations-guest-reviews.ts`, its pure tests, `routines.guest-reviews.tsx`, `arrival-team-a-visibility-sql.test.ts`, directory rule and staged visibility package. Generated route tree updated automatically. Package checksum verification passed. No unrelated business logic changed.

Full-suite attempt in this pass did not finish and was stopped while entering `pilot-dispatch-sql.test.ts`; no final totals or clean full-suite claim. Nine failures were already visible in older Admin/role/grouped-menu, protected-Admin-switch and priority-source assertions, consistent with the previously recorded unresolved suite categories. No tests weakened. Full-suite acceptance remains Not built. All 82 focused checks completed successfully separately.
