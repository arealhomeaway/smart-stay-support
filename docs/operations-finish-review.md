# Operations finish review, Dec 8

Checked code, live database, isolated package tests and signed-in test-account desktop/phone pages. Published app not checked or changed.

## Applied
Dec 8 layout follow-up: `src/components/AppShell.tsx` now permits the Operations content frame to shrink; previously the Claims table's minimum width expanded the entire page. `src/routes/_authenticated/claims.index.tsx` explicitly permits its content to shrink. No data, authority or save behavior changed. Signed-in real-record desktop (1280px) and phone (390px) checks show page width equals viewport width, table scrolling stays inside its frame, and a real claim opens and closes without runtime errors. Emily approved publication; deployment requested separately after checks. Roms's save walkthrough remains pending.

All four approved packages are applied. Receipts sit in each package's APPLIED.md. Backlog archive retained every original status/owner and both restarted imports. Three schema packages share migration 0408 with separate approval audits and exact body/ACL readback.

## Verification and remaining work
- 46 affected tests passed, 0 failed across 10 files (archive/undo/drift, handoff, inspection, lead saves, email separation, coverage dates, bulk protections and screen words).
- First memory-safe full run: 575 files, 570 passed and five failed. Corrected the superseded expectations and restored the shared TicketTable in Oversight instead of weakening that contract. Final full suite: **5,311 pass, 5 skip, 0 fail across 577 files**, completed in 6m37s with two fresh-process workers. Automatic build/typecheck log says build OK after the test typing correction.
- Preview build log was OK after edits. No manual build or typecheck run; platform performs those checks. Final desktop Claims capture revealed page-level horizontal overflow; final layout acceptance is therefore not passed. Phone screenshots from the earlier pass do not override that finding.
- Claims, Coverage, Oversight, Leads, Handoffs, Standards and current-page guide loaded on desktop/phone with no horizontal page overflow or runtime errors. Those screenshots preceded the final compact header; final frame check is recorded separately if performed.
- Temporary account opened the signed-in screens but could not enter the demo view needed for its safe Claims and lead fixtures. Browser saves remain unverified. Every temporary claim, lead and inactive role was removed through the signed-in app client; live readback confirmed zero remaining claims, leads, roles or coverage overrides. Roms will perform the real-PC phone walkthrough tomorrow, as Emily requested; this is not a calendar booking.
- New incoming-lead category is Resolve: lead. Direct Bookings stays Resolve: direct booking. New intake code needs publication; no real email intake was triggered this turn.
- Inspection forward automation is active; cleaning creation coverage remains unverified.
- Oversight deliberately does not mark all late checks as on time: BN10 requires accurate scorecard capture. Old outside-Resolve shortcut is removed, not replaced with fabricated completion dates.
- Completed a read-only review of the full guide catalog against current screens. Corrected inaccurate vendor, homeowner, onboarding and Operations entries, actual history/import URL keys, and the claim-drawer context. The exact Claims and Coverage list guide wording is retained. Generic retained entries are not treated as proof of a browser walkthrough.
- Nothing published or externally sent. Existing staff permissions, shifts, schedules and switches were not changed. The temporary test account alone received a temporary Admin role; managed account cleanup removes it at turn end.

## Continuation changes (Dec 8)

See `docs/operations-phone-walkthrough.md` for Roms and the Supervisor. The unfinished real save checks are explicit, not marked as passed.

| Existing file | Before | Now |
|---|---|---|
| `src/components/operations/AllOpenTicketsTable.tsx` | Separate older HTML table | Shared Queue TicketTable, flat rows, source/priority/status chips and canonical owner display; existing bulk saves unchanged |
| `src/components/queue/TicketTable.tsx` | Text-only leading header | Optional Select all control; existing callers unchanged |
| `src/components/operations/OverdueArrivalChecksCard.tsx` | Mixed demo/live count and early zero | Waits for settled context, filters the home demo flag and displays loading/error honestly |
| `src/components/operations/TeamBQueue.tsx` | Constructed priority code | Uses existing canonical priority metadata |
| `src/components/HelpFeedback.tsx` | Base-page guide even inside a claim | Existing global control picks up the open claim guide and returns to the page after close |
| `src/components/claims/ClaimDrawer.tsx` | No guide context marker | Marks its existing drawer for the shared guide; claim writes unchanged |
| `src/lib/page-guides.ts` | Inaccurate generic entries and file-route URLs | Reviewed page-specific wording, real URL keys, drawer guide and exact-before-dynamic resolution |
| `src/lib/shell-nav.ts` | New email-lead links required management capability | PC links use existing booking-work capability; settings and database authority unchanged |
| `src/lib/oversight-bulk.ts` | Display shape omitted owner fallback and waiting detail | Optional canonical display fields; selection and lock rules unchanged |
| `src/lib/__tests__/menu-cleanup.test.ts` | Previous menu and Work Orders location | Approved Team A/B/Both teams groups and retained switch behavior |
| `src/lib/__tests__/databases.test.ts` | Claims in My day | Claims in Both teams; Databases remains after Direct Bookings |
| `src/lib/__tests__/fix-batch-2.test.ts` | Standards in PC Team group | PC retains coverage/playbooks; leadership standards placement |
| `src/lib/__tests__/export-check-access.test.ts` | Previous Oversight source-link assertion | Retained authority matrix and read-only Export check; not a verified new navigation path |
| `src/lib/__tests__/ticket-panel-wording.test.ts` | Removed legacy Oversight sections | Concrete canonical live/held/archive/demo/onboarding population checks |
| `src/lib/__tests__/ticket-table.test.ts` | Table rendered directly by old page | Shared table required in new Queue and Oversight implementation |
| `src/lib/__tests__/ticket-tabs.test.ts` | Guide keys mistaken for links | Checks actual navigation links; imported-page switch and historical ticket assertions retained |
| `src/lib/__tests__/top-bar-record-routine.test.ts` | Old button label and duplicate Routine page action | Single New ticket beside shared routine overlay; same role and event checks |
| `roadmap.md` | Unnamed phone reviewer and old suite failures | Roms tomorrow and explicit remaining acceptance work |

New files: `src/lib/__tests__/page-guides.test.ts`, `src/lib/__tests__/operations-leads-access.test.ts`, and `docs/operations-phone-walkthrough.md`.

### Deviations and blockers
- Oversight does not implement the spec’s blanket “completed on time” scorecard credit: BN10 accurate capture is retained. Dated evidence and an explicitly approved replacement are still required.
- Claims/Coverage/lead save-and-readback browser verification is incomplete; Roms and a Supervisor need the permitted test cases.
- New incoming-email code is built but unpublished, so a live new-message flow is not verified.
- The retained Export check authority is tested; its old Oversight entry link was removed in the prior layout pass and is not claimed restored.

## Earlier existing files changed this pass
- src/components/AppShell.tsx: compact Operations header replaces the crowded header on named Operations pages; other portals retain their header.
- src/components/HelpFeedback.tsx: current-page guide is nonmodal and its close target is 44px.
- src/components/operations/OperationsCoverage.tsx: removes split date inputs, uses one validated Dates field, retains canonical saves and read-only guard.
- src/components/operations/OverdueArrivalChecksCard.tsx: obsolete bulk closure removed; links to arrival records without claiming on-time completion.
- src/routes/_authenticated/team.tsx: removes Schedule/Users tabs; preserves authorized people management in a collapsed section.
- src/lib/mail-categories.ts: adds distinct Operations lead category while retaining Direct Booking and retired-tag rules.
- src/lib/mailbox.server.ts: existing sweep and notification paths recognize the new category with unchanged deduplication and safety.
- src/lib/outlook-lead.server.ts: creates ordinary Operations leads with canonical scheduled ownership; Direct Bookings unchanged.
- src/lib/operations-leads.ts: recognizes actual Outlook provenance without admitting Direct Bookings.
- src/lib/shell-nav.ts: removes old Claims and Oversight sub-tab matches while retaining old page URLs.
- src/lib/__tests__/access-fixes-build5.test.ts and appshell-nav-claims-recovery-in-my-day.test.ts: reconcile approved Operations and Automations navigation.
- src/lib/__tests__/mail-categories.test.ts: adds concrete category and quote-separation assertions.
- roadmap.md: current approved applications and unfinished acceptance work.
- src/integrations/supabase/types.ts and drizzle/migrations/meta files: regenerated by the migration tool, not hand-edited.

## Earlier-pass file inventory
## Existing files changed

Every changed existing file is listed below; new package/module files are separately discoverable in the saved source. The changes stay within the requested Operations rebuilding and test correction.

- `docs/pending/operations-email-leads/README.md`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-email-leads/preflight.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-email-leads/undo.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-email-leads/up.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-immediate-shift-handoff/README.md`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-immediate-shift-handoff/captured-function.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-immediate-shift-handoff/preflight.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-immediate-shift-handoff/undo.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-immediate-shift-handoff/up.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-november-backlog/README.md`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-november-backlog/captured-tickets.json`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-november-backlog/preflight.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-november-backlog/undo.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `docs/pending/operations-november-backlog/up.sql`: Finalized staged capture/undo/preflight in the earlier staging pass; subsequent approved application is documented in APPLIED.md.
- `roadmap.md`: Updated pending acceptance tasks and explicit blockers.
- `src/components/AppShell.tsx`: Old menu/help frame to requested Operations grouping and current-page guide.
- `src/components/HelpFeedback.tsx`: Old menu/help frame to requested Operations grouping and current-page guide.
- `src/components/home/ShiftEndBanner.tsx`: Old prompt to handoff-page-aware banner.
- `src/components/operations/AllOpenTicketsTable.tsx`: Bulk tools/selection changed to skip locked due dates with explicit count.
- `src/components/operations/OperationsLeads.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/components/operations/TeamBReviewRows.tsx`: Maintenance-only classification to inspection-aware canonical review display/sweep.
- `src/lib/AGENTS.md`: Recorded canonical module/action boundaries and why.
- `src/lib/__tests__/automations-list-sql.test.ts`: Reconciled affected rule tests with approved behavior.
- `src/lib/__tests__/oversight-bulk.test.ts`: Reconciled affected rule tests with approved behavior.
- `src/lib/breezeway-bridge.ts`: Maintenance-only classification to inspection-aware canonical review display/sweep.
- `src/lib/operations-claims.ts`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/lib/operations-handoff.ts`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/lib/operations-leads.functions.ts`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/lib/operations-leads.ts`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/lib/oversight-bulk.ts`: Bulk tools/selection changed to skip locked due dates with explicit count.
- `src/lib/queue-bulk.functions.ts`: Bulk tools/selection changed to skip locked due dates with explicit count.
- `src/lib/queue-bulk.ts`: Bulk tools/selection changed to skip locked due dates with explicit count.
- `src/lib/shell-nav.ts`: Old menu/help frame to requested Operations grouping and current-page guide.
- `src/lib/team-b-view.ts`: Maintenance-only classification to inspection-aware canonical review display/sweep.
- `src/routeTree.gen.ts`: Automatically discovered new options-sent route; not manually edited.
- `src/routes/_authenticated/claims.index.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/claims.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/guest-ready-standards.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/leads.index.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/leads.options-sent.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/leads.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/oversight.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/prepare-handoffs.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
- `src/routes/_authenticated/team.tsx`: Prior page content to requested table or compact workflow, preserving canonical write paths.
