# Remaining work review, Dec 12

Checked current source, approved Operations PDF/spec and mockup requirements, live functions/records, native PostgreSQL contention, and a signed-in staff test-home save. Published code was not changed or validated against this preview.

## Status
| Item | Status | Evidence / remaining approval |
|---|---|---|
| Simultaneous Direct Booking prevention | Partly | Native independent connections observed advisory-lock contention; one request, two messages, two receipts; replay adds no history. Application still waits for **Approved: apply outlook-conversation-dedupe**. Existing duplicate requests unchanged. |
| Staff automatic enrollment | Partly | Two clearly marked demo homes saved through the real Onboarding form. Missing homeowner is flagged. With homeowner name and no email/date, a draft program and durable actor-bound enrollment checkpoint are saved, plus email/closing follow-ups. Real homes unchanged. Full email/login/closing completion is not tested because no email sends are approved. Ordinary staff cannot instantiate a leadership-only published onboarding plan; this is a separate retained restriction. |
| Operations spec/mockup check | Built as written (review) | All 36 requirements compared below. Remaining behavioral and visual acceptance gaps are explicit, not marked as finished. |
| Cleaning coverage check | Built as written (review) | 22 housekeeping mirror visits on Dec 11–12, including two Finished, have no matching Departure Review. Not every housekeeping task is a clean (pool service and guest gift tasks included). Existing creator needs a finished clean and departed matched stay; vacancy/scheduled-clean coverage is not implemented. Live gate setting is absent. No switches/backfill changed. |
| Guest-review Ticket linking | Partly | Existing screens now call one authenticated routine transaction; two saved milestones, close gate, derived home, Maintenance: standard, bidirectional links, history, replay and deterministic Cancel. Isolated practice passes. Waits for **Approved: apply guest-review-ticket-linking** before real browser saves. |
| Owner Target | Partly | All owners / Active Owner only / Standard Owner only in plan-step editor, existing structured condition and template snapshot; ordinary adapter filters as well. Isolated generator checks pass. Waits for **Approved: apply onboarding-owner-target** before published-plan use. Existing plans/settings unchanged. |
| #79 and alert wording | Partly | Live seven alert functions already use ticket_display_ref; do not reapply old package. More current screen/email/date projections now use the shared formatter. Existing sent messages remain unchanged. Legacy projections lacking creation time remain explicit limitations. |
| Fern Avenue / Daniel Court settings | Partly | Both live Owner Types are Active Owner, but modules still omit active_owner. Existing exact two-home **ao-module-sync** package is retained; waits for **Approved: apply ao-module-sync**. No program/card/login release proposed. |

## Operations 36-item comparison
“Present” is source evidence, not a complete signed-in save/walkthrough. Partly = not accepted as complete.
| # | Element | Result | Remaining gap |
|---|---|---|---|
|1|Compact header|Partly|Extra routine action; New ticket frame mismatch.|
|2|End-shift banner|Present|Full role/device acceptance pending.|
|3|Grouped navigation|Partly|Every role/badge still needs rendered acceptance.|
|4|Page guide|Partly|Catalog exists; full route/step walkthrough pending.|
|5|Routine cards|Different|Four replacements plus explicitly retained routines.|
|6|Arrival list|Present|Team A access retained.|
|7|Four arrival steps|Partly|Per-stay lock/guidebook facts and exact playbook link incomplete.|
|8|Two guest-review milestones|Partly|New atomic save staged; not applied.|
|9|Review-to-Ticket round trip|Partly|New atomic linking staged; real save not tested.|
|10|Operations email leads|Present|Direct Booking category stays separate.|
|11|Lead follow-up|Partly|48-hour source rule present; real role save pending.|
|12|Queue tabs/counts|Present|One shared filtered population.|
|13|Queue filters|Present|Applied before counts/roll-up.|
|14|Nine columns/review rows|Partly|Review ownership/actions incomplete.|
|15|Claim reported-issue group|Not built|Currently claims only representative Ticket; group history incorrect.|
|16|New Team B tickets unclaimed|Partly|Creator exception exists, other Team B tickets still hit scheduled routing.|
|17|Quick note|Partly|Ticket rows only; review rows lack the action.|
|18|Reported-issue roll-up|Partly|Earliest due independent of urgency and atomic group history incomplete.|
|19|Replacement Ticket panel|Partly|Playbook goes to directory rather than exact guide.|
|20|Panel close/reopen/handoff|Partly|Bespoke handoff does not use next-shift transaction.|
|21|Breezeway send|Present|Applied 0406 and prior Fitzgerald test receipt; no new external send.|
|22|Updates/history|Partly|Newest-first author display exists; read errors ignored.|
|23|Six New ticket types/dates|Partly|Does not read saved standards for all date decisions.|
|24|Create and send|Partly|Existing send remains after committed Ticket; generic creation/history not atomic.|
|25|Prepare handoffs|Partly|Canonical immediate transaction present; role save pending.|
|26|Claims|Partly|Deadline-first current records present; complete role-save acceptance pending.|
|27|Oversight cards|Present|Two cards/shared Ticket table.|
|28|Mark overdue records on time|Different|Rejected by Emily; no fabricated scorecard credit.|
|29|Onboarding work diagnostic|Different|Counts ticket-linked work, not all work-order mirrors.|
|30|Oversight bulk/panels|Partly|Review population omitted; description opens old full page.|
|31|Coverage|Partly|Canonical save present; full role save pending.|
|32|Guest-ready standards|Partly|Canonical rule exists, New ticket integration incomplete.|
|33|Exact history|Partly|Claim and roll-up messages differ from spec.|
|34|Phone fit/44px|Partly|Prior Claims overflow fix recorded; every page not signed off.|
|35|Preserve Team A|Partly|Current access retained; full untouched-page regression acceptance pending.|
|36|Independent acceptance|Not built|Roms/Supervisor walkthrough and full safe-save acceptance remain.|

## Cleaning coverage evidence
Live create_departure_review_from_clean(uuid) requires housekeeping, Finished/Approved/Closed, departed reservation snapshot or matched stay, forward start line, and enabled app_settings departure_review_live_homes for real homes. That setting is absent. This is separate from the enabled Breezeway bridge and arrival flags (both true, updated 2026-11-16 12:09:06 UTC). Do not assume those flags enable Departure Reviews.

Finished visits without a review: **628 Joy Ct** (finished Dec 11 21:56:59 UTC), **904 NE 34th Ter** (21:14:57 UTC). Both have no reservation snapshot. Current report includes scheduled vacancy cleans and non-clean housekeeping records so it does not mislabel 22 tasks as 22 missing required reviews. Extend the canonical creator only under a reviewed, separately approved coverage package; do not backfill or turn the live switch on as part of this check.

## Approval packages and safety
- outlook-conversation-dedupe: native concurrency practice now passed; no real Outlook messages sent.
- guest-review-ticket-linking: current routine body captured; preflight pins live definition; undo retains rows/history. New private helpers, no new tables/role assignments. Missing support fails closed.
- onboarding-owner-target: current creator captured; existing authority/ACL retained; undo retains created Tasks; no snapshots republished.
- ao-module-sync: exact two existing homes only; one history per home plus audit, no owner notice/email.

Nothing published. Only specifically approved temporary test access and test homes were written live. Test cleanup/temporary access removal is tracked separately and must finish before reporting final completion.

## Modified existing files
- `docs/pending/outlook-conversation-dedupe/README.md`: Updated current request status, verification and approval documentation.
- `roadmap.md`: Updated current request status, verification and approval documentation.
- `src/components/home/LeadershipHome.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/components/onboarding/TemplateV2Settings.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/components/onboarding/project-db/AddHomePanel.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/components/work-entry/HomeRepeatFlags.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/components/work-entry/PropertyWorkHistory.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/hooks/useShiftHandoffs.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/__tests__/deadline-alerts.test.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/__tests__/onboarding-template-setup.test.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/__tests__/plan-rules.test.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/attachments.server.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/deadline-alerts.server.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/deadline-alerts.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/email-composer.server.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/home-records.data.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/home-records.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/onboarding-template-admin.server.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/onboarding-template-catalog.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/onboarding-template.server.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/onboarding-template.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/plan-rules.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/record-routine.functions.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/shift-handoffs.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/lib/v2-workflow.functions.ts`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/routes/_authenticated/owner_.work.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/routes/_authenticated/property.$propertyId.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/routes/_authenticated/routines.guest-review.$reviewId.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/routes/_authenticated/shift-handoffs.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/routes/_authenticated/supervisor-check.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/routes/_authenticated/team-b.new-ticket.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.
- `src/routes/_authenticated/tickets.$ticketId.tsx`: Updated the requested Owner Target, guest-review linking, ticket-number display, test-home isolation or their regression coverage; canonical unrelated behavior retained.

## Latest verification
Focused practice: 21 tests passed in the four new/changed rule files. Expanded affected regression: 109 passed and one new display assertion used the wrong surrounding existing clock name; corrected it to assert the exact requested reference without changing production wording. The final full suite is running against the current files. Automatic build/typecheck log: build OK at 00:33:40 UTC.

Enrollment browser readback verified the draft program/cards on desktop; phone recheck timed out before the program section, so phone acceptance is not claimed. Test homes remain isolated and have no homeowner email/login; program owner notifications and test-related email_log reads returned zero.

Cleanup access approved Dec 12: a fresh temporary cleanup user received Admin solely for the two named demo homes. The first home's canonical Delete property check returned “Other linked records must be kept” and disabled deletion. No removal was attempted, no shared demo reset was used, and the fresh session explicitly required leaving earlier test-user rows unchanged. Cleanup remains blocked on a supported retained-record cleanup path; temporary access is removed before closing the turn.

Root AGENTS.md is already above its size budget; new structural rules were not appended because existing user-authored rules must remain unchanged.
