# Operations rebuild, first implementation pass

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
| 5 | Routine Work four cards | Not built | Existing page retained |
| 6 | Arrival list | Not built | Existing page retained |
| 7 | Four-step arrival check | Not built | Live reader lacks saved steps; requires staged canonical change |
| 8 | Guest review two-step workflow | Not built | Existing workflow retained |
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
| 28 | Accurate bulk on-time arrival closure | Not built | Requires canonical staged change |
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

Continue the remaining spec pages and shared frame. Stage all canonical database behavior changes with captured live definitions, exact ACL-preserving undo, preflight, isolated practice and checksums. Then verify real save/readback flows in authorized test records, the whole suite and every named desktop/phone page. No database approval package is ready from this pass; no publishing.
