# Active Owner report downloads (Emily, Dec 30)
- [x] PDF stopped on line breaks or symbols in an activity note (Linder, Loutos, Syska, Ramsey). Fixed; Emily approved publishing and the assistant published it Dec 30.
- [x] Built after Emily's approval Dec 30: homeowner CSV and PDF share one layout (short summary, one row per activity, full notes); cleaning hours beside homeowner hours on Program oversight and its three downloads, staff only. No database change.
- [ ] Publish the report build: waits on Emily's approval.
- [ ] Before final reports are released: a Director or Admin reviews the cleaning time in STR cleaner time (12 cleaner accounts not classified, 4 long cleanings).
- [x] D&A General Services LLC and ModMaids marked as companies Dec 30 at Emily's request, on the page as her; their repeated time no longer counts and every named cleaner's hours are unchanged.

# Delete 13800 N. Avery Ln., contract fell through (Emily, Dec 30)
- [x] Found the exact refusal reasons with the live check: OwnerRez ID, one empty budget, Active Owner and other linked records.
- [x] Staged and practiced `property-delete-fell-through` (rule) and `avery-delete` (this home) on an isolated full-structure copy, with undo.
- [x] Applied `property-delete-fell-through` (0431) and `avery-delete` Dec 30 after exact approvals: Avery removed via the checked Delete property action (`property.deleted` audit `0213080e-6876-4145-ad01-b53c31fec9d0`), permanent snapshot saved, Runk program active starting Jan 8, 2027 with main home moved to 7408 N 159th East Ave and both remaining homes untouched, 0 new notices/emails, homeowner preview shows 0 open cards and no Avery. Updated register H9 and saved deletion rule. Nothing to publish.
- [x] Emily answered the three Avery questions (Dec 30): Kati will turn off Avery in OwnerRez and Breezeway; Runk keeps its Jan 8, 2027 start date; start opportunity plans for 7408 N 159th East Ave and 6619 S. Aster Ave.
- [x] Applied `runk-start-opportunity-plans` Dec 30 after exact approval (audit `d58ed915-04d0-4ccd-b11f-106ac941b995`): 69 cards per home, 52 open and 17 locked, 0 notices/emails, start date still Jan 8, 2027. Nothing to publish.
- [x] Runk reminder emails: Emily decided Dec 30 not to hold them. She emails the Runks and schedules the meeting. Nothing built.

# Active Owner: 3400 N Fern Avenue service-agreement staff closure (Emily, Dec 30)
- [x] Applied `fern-close-service-agreement` Dec 30 after exact approval: A39 closed by staff (`closed_at` and `expired_at` set, `owner_completed_at`/response/hours empty), A26 still open, DocuSign task still open, 0 notices/emails, audit row `99a34702-c356-4df7-a262-5406b5fa915d` written. Verified in the read-only homeowner preview for 3400 N Fern Avenue (both Rachel and Mike are active members of the program). Not published.

# Breezeway review and approved homeowner details (approved plan, Dec 16)
# Active Owner: 3400 N Fern Avenue two-card unlock (Emily, Dec 29)
- [x] Applied `fern-unlock-two-cards` Dec 29 after exact approval: A26 and A39 open, the two onboarding tasks still open, other cards unchanged, 0 notices/emails, no reminder set. Read as each homeowner account in the database and through the read-only homeowner preview; neither homeowner's login was used.

# Active Owner: multi-home enrollment guard fix + Runk enrollment (Emily, Dec 29)
- [x] Applied `ao-multi-home-enrollment` Dec 29 as 0430 after exact approval: both homes included in the one Runk program, both setup items closed, 0 notices/welcome emails, homeowner preview lists all three homes. Card plans for the two new homes are not started (automatic plan off, as at 13800 N. Avery Ln.). Not published.

# Breezeway review and approved homeowner details (approved plan, Dec 16)
- [x] Confirmed the checklist-response endpoint and read completed tasks without writing property records or Breezeway work.
- [x] Staged additive capture/mapping/review/owner-publication storage with exact live-function capture, undo, preflight and checksums; top-level SQL parses locally.
- [x] Built Admin mappings and the department-scoped shared review page over existing guarded actions; staged browser checks show no external writes.
- [x] Coded approval-only completion for newly linked onboarding Tasks while preserving existing links, completed Tasks and canonical guards.
- [x] Isolated structural and behavior practice passed before application. Applied 0427 after Emily's exact approval and 0428 for the advised mapping-history index; live RLS, privileges, audit, zero-backfill and signed-in read-only page checks passed. Emily approved verification at 9211 Fitzgerald on Dec 16; real property writes remain outside that approval.
- [x] Post-application full regression passed: 5,517 passed, 5 skipped, 0 failed across 612 files; final typecheck passed. Pre-application regression passed with 5,515 passing tests. Publishing approved by Emily Dec 16.

- [ ] Fitzgerald verification on marked test work order 181626407 (Emily, Dec 17): capture had failed on every completed work order (database call lost its client); fixed with a regression check and the test captured. Signed-in send-back passed: review Sent back, Breezeway reopened to In Progress with one delivered comment, no homeowner details published. Approve not tested: the checklist has no individual answers (summary text is not part of the checklist read) and Approve needs at least one checked answer. Waits on Emily: individual answers saved, work order closed again, and approval to publish the capture fix. Scope showed Operations (home handed off, no linked Onboarding Task).
- [ ] Capture fix publishing requested Dec 17 00:47 UTC (commit b8b877c0) after clean build/typecheck, zero unfinished email_job_runs, three security warnings and no critical findings; deployment completion not yet verified; confirming full suite passed Dec 17 01:03 UTC: 5,583 passed, 5 skipped, 0 failed across 614 files. Emily approved publishing the capture fix Dec 17 00:45 UTC. Full suite after the fix: 5,563 passed, 5 skipped, 1 failed (screen wording check on the Weather Watch test message, from a separate change); corrected with identical message text.
- [x] Publishing requested Dec 16 at 23:36 UTC for smart-stay-support.lovable.app after clean build/typecheck, no running build, zero unfinished email_job_runs and a fresh quick security scan (three warnings, no critical findings). Deployment completion not yet verified.

# Ops Fix 1 of 3: clear stale work (Emily, Dec 15)
- [x] Code built: Expired view/Reopen, waiting text, supervisor message, overnight banner window, Home order, handoff window, Old backlog tab + Close all, shared open rule, Escalated label.
- [x] Applied 0425 after Emily's exact approval: 55 Direct Bookings expired with one grouped in-app Supervisor alert; 151 arrival checks and 151 linked Tickets closed off scorecards; exact approved SQL, permissions, history and audit verified.
- [x] Signed-in screen checks: Expired 55/Reopen, 0 open arrival checks, Team B Old backlog/Close all, and Home 128 = Team A 5 + Team B 118 + Other 5. No review closes, Reopen clicks or publishing.
- [x] Corrected both Oversight arrival totals to use the existing test marker instead of an unsupported home join; screen now reads 0 overdue and 151 Not recorded. Thirteen focused tests pass; build/typecheck OK.
- [x] Full regression passed after application: 5,441 passed, 5 skipped, 0 failed across 5,446 tests.
- [ ] Open counts are tickets only everywhere: signed-in desktop/phone checks show 128 on Home, Team A Queue, Team B Queue and Oversight; Team A's one Work Order and Team B's Tickets/Reviews are separate; no errors or phone overflow. Full regression running; do not publish.

# Help ticket #88 (Kati, Dec 4; Emily, Dec 14)
- [x] Help #90: Team B Close showed success when refused; now shows reason and asks What happened. Ticket 4941 still open for the team to close.
- [x] Help #89: overnight Today/Routine wait for morning. Applied Dec 14 (0424); first real overnight ticket not yet observed.
- [x] Reproduced the blocker from the live check and prior canonical attempt: the home's own Help ticket caused "Other linked records must be kept." Trace itself was removed through the separately approved Dec 14 transaction.
- [x] Applied property-delete-help-links as 0423 after Emily's exact approval; live function/ACL/audit readback passed, unrelated permissions and lifecycle rules unchanged. Fifty linked Help tickets and 15 Onboarding homes stayed unchanged.
- [x] Isolated synthetic practice: 44 property-deletion tests passed, including Help retention/history, atomic rollback, repeat refusal and exact undo; live preflight fingerprints matched. Strengthened foreign-key fixture rerun pending while the full suite runs.
- [x] Signed-in desktop/phone dialog checked without writes on 2601 W 65th St S: existing OwnerRez/other-record blocks and disabled Delete retained, no page errors/overflow. Help-only browser deletion remains unverified because no eligible linked home exists and no synthetic live deletion was approved.
- [x] Ticket #88 left open with no reply; zero emails/homeowner notices after application; nothing published.

# Roadmap
- [x] Homeowner hours Delete (Emily, Dec 14): applied 0422 after exact approval; signed-in desktop/phone edit and Delete, current-only My history, staff-entered and completed-card cases passed on the demo home. Nine synthetic versions archived; five Delete audits; zero notices/emails; Cassidy untouched. full regression 5,407 pass, 5 skip, 0 fail.

## Cassidy Loutos hour corrections and written-list entries (Emily, Dec 14)
- [x] Archived the confirmed Dec 5 duplicate floor-plan entry; retained the Dec 1 floor-plan entry and its history.
- [x] Restored the Dec 2 Cassidy mood-board entry through normal amendment/archive history.
- [x] Corrected the estimate entry to Dec 2, 30 minutes through normal amendment history.
- [x] Added exactly eight Dec 8–14 entries from Cassidy's written list, including the additional Dec 14 meeting-email entry, attributed to staff entry on the owner's behalf; excluded her Dec 5 utilities line.
- [x] Verified 740 -> 1,015 counted minutes (12 hr 20 -> 16 hr 55), 8 -> 16 counted entries, ten history events, twelve audit rows and zero owner notices/emails; no other entries or publishing.

## Approved work (Emily, Dec 14)
- [x] Applied outlook-conversation-dedupe (0417), guest-review-ticket-linking (0418), onboarding-owner-target (0419), ao-module-sync (two exact homes), ao-transparent-files (0420). Live readback and focused practice passed; no notices sent.
- [x] Hid both marked test homes and their draft demo program by archiving, preserving retained records; no temporary roles remain.
- [x] Daniel A26 opens with its floor-plan file in read-only phone and desktop preview.
- [x] Cleaning preview safeguards and vacancy/gated-match review package practiced and applied Dec 14 (0421) after named approval; existing reviews stay three. Automatic forward-only matching/import connection and activation remain unfinished; no switch/backfill changed.
- [x] Trace: verified private row backup and isolated exact-package deletion practice; applied after Approved: apply trace-test-delete. Target, Tasks and work items gone; Help #88 retained/new/unlinked with one note; distinct Tracey Jo Rd home retained; deletion audit present.
- [x] Full suite finished: 5,396 passed, five skipped, zero failures across 5,401 tests/593 files. Later cleaning/file-sharing tests passed separately; the full run began before they were added. No Fitzgerald send or publishing.

## Remaining work (Emily, Dec 12)
- [x] Native simultaneous Outlook intake practiced: actual advisory contention, one request/two emails/two receipts, replay unchanged. Ready for named application approval.
- [x] Signed-in Onboarding staff saved two clearly marked demo homes: missing homeowner flagged; homeowner name/no email/date creates one draft program with actor-bound checkpoints and follow-ups. Owner page reads back cards. No owner notices created. Full login/closing completion is not verified; published-plan creation remains leadership-only.
- [x] All 36 Operations acceptance elements compared with source/spec; cleaning coverage checked against live mirrors, matches, creator and gate. Full results and remaining gaps in docs/remaining-work-dec12.md.
- [x] Built canonical guest-review linking and independent progress/close; isolated practice passes. Waits for Approved: apply guest-review-ticket-linking before real browser saves.
- [x] Added Owner Target in the existing condition/snapshot model; both generation paths covered and isolated practice passes. Waits for Approved: apply onboarding-owner-target.
- [x] Extended shared #79 display formatting; live seven alert functions already formatted. Fern/Daniel module mismatch confirmed; existing ao-module-sync remains approval-gated. Date-less legacy projections still need separate completion.
- [x] Two approved demo homes hidden as test data Dec 14; property/program archived, records retained, no access left behind.
- [x] Dec 12 full suite finished: 5,396 passed, five skipped, zero failures. Dec 14 regression is tracked above.

## Cards never close by themselves (Emily, Dec 11): only the homeowner closes a card
- [x] Applied ao-no-auto-close (0415): 12 cards reopened.
- [x] Checked documents on the 12 reopened cards: none shared with homeowners.
- [x] Applied ao-linked-step-files (0416).
- [x] Applied ao-transparent-files Dec 14 (0420), three home files shared, unrelated Fern SOP archived/internal.
- [x] Daniel Court A26 opened; floor-plan file displays on phone/desktop and opens as a PDF in read-only preview.
- [x] E 153rd St files show and open in the preview, phone and desktop (preview now reads card files).
- [ ] Waiting on files: New House Assessment reports for Fern and E 153rd St.
- [ ] Apply docs/pending/ao-no-auto-close (waits on "Approved: apply ao-no-auto-close"): rule fix + reopen Rachel's guest-ready assessment card.
- [x] Other homes' closed cards added to the package (Emily: reopen all).

## Full test suite (Emily, Dec 10, 00:28 UTC)
- [x] Complete suite finished: 5,377 tests across 588 files, 5,371 passed, five skipped, one failed (442 seconds). The weekly-scorecard reminder test also fails alone: its date uses UTC Thursday while the production rule correctly waits for Thursday Central; the run was Wednesday Central. No app/test fixes or publishing.
- [x] Correct the weekly-scorecard reminder fixture to the most recent Thursday in Central time; retain the reminder assertions and add explicit winter/summer midnight boundary checks. Production rules unchanged.
- [x] Reran the complete suite twice after the Central-time fixture correction. Each covered 5,378 tests across 588 files: 5,372 passed, five skipped, one failed. Reminder tests passed in both. First run had a portal test's five-second timeout (all 11 portal tests pass alone); second run with a 15-second timeout had an unrelated history-order assertion fail (all 20 scorecard tests pass alone). Suite is not green; no publishing.
- [ ] Stabilize the unrelated scorecard history-order fixture if requested; timestamps can tie and its alphabetical secondary sort does not preserve event order. No production behavior or additional test was changed.

## Trace deletion, duplicate prevention and auto-enroll (Emily, Dec 10)
- [x] Checked Trace in code, live records and the signed-in canonical safety action. Exact target is Test 345 at 5253 Trace, not the live Tracey Jo Rd home. Existing delete fix is already applied; Help #88 is a current deletion blocker.
- [ ] Apply Trace removal only after the staged transaction's explicit approval, complete-scope backup and isolated deletion practice. The proposed transaction preserves/unlinks Help #88, then rechecks canonical safety; it is not ready to apply yet.
- [x] Built atomic Outlook creation/history/receipts and updated mailbox settlement; isolated same-thread, moved-message, crash/retry, history-rollback and category tests pass. No existing Michelle record was merged or changed.
- [ ] Native two-connection contention practice and exact approval of outlook-conversation-dedupe are still required before live application/publishing. PGlite tests do not prove native simultaneous transaction behavior.
- [x] Revised ao-auto-enroll with protected transaction/home/input/actor/checkpoint context, eight narrowly scoped canonical allowances and no global Director-helper changes. Real nested canonical calls, missing email/date, identity, actor retry and undo pass in isolated captured table shapes.
- [x] Applied ao-auto-enroll on Emily's Dec 10 exact approval (0411), plus inherited-grant restriction (0412) to match the approved server-only writes. All ten preflight checks, 40 focused tests and eight final live readback checks passed; Director helper and nine existing programs unchanged.
- [ ] Verify automatic enrollment through a signed-in originating home save/readback before publishing. Full-production trigger/delivery practice remains unverified; full regression completed with one failure. No home/account/program/release was created for the application check.
- [x] Full regression completed on Dec 10: 5,371 passed, five skipped, one date-sensitive manual-tracker test failed; affected intake adapters now pass. No publishing; the remaining fixture failure is recorded above.

## Emily's duplicate-request and retirement review (Dec 9)
- [x] Investigated Michelle Anton's two Direct Booking requests against live leads, mailbox events, indexes and intake code: different emails in the same Outlook conversation were claimed concurrently; the thread lookup only sees settled records. Root cause documented in .lovable/reviews/dec9-duplicates-and-retirements.md. No records merged or changed.
- [ ] Prevent same-conversation concurrent creation through a reviewed atomic thread reservation, with isolated concurrency/retry tests; requested Dec 10 above. Repair Michelle's duplicate only under separately approved live-data changes.
- [x] Drop the proposed Oversight on-time-credit button. Current Oversight has no such button; keep automatic timestamp-based scorecard capture unchanged.
- [x] Withdraw the old ops-simplification package from future application. Keep its files/history; later Operations rebuild is the current direction, not another backlog migration.
- [x] Retained and finished the ao-auto-enroll database prerequisite under Dec 10 approval; automatic wrapper, protected context and setup-items table are installed. Originating-save verification remains open above.
- [ ] 5253 Trace deletion requested Dec 10; exact target and protected live home checked above. Execution still requires the staged package's exact approval words.

## Leadership Home visual refresh (Emily, Dec 8)
- [x] Matched Onboarding Home's daily real-home photo and slim banner; three distinct health summaries, clearer Operations/team split, side-by-side Onboarding and Active Owner detail, and existing completion progress. All information, access and calculations preserved.
- [x] Real signed-in Home checked at desktop and 390px phone: real counts, loaded photo, refresh, Onboarding and return navigation, no overflow or runtime errors. Full suite 5,353 pass, zero fail, five skipped; six leadership tests pass; automatic build OK. Unpublished, no database changes.

## Active Owner walkthrough and publishing (Emily, Dec 8)
- [x] Walked Rachel's real-data read-only homeowner preview on desktop and phone: 19 maintenance records, no real stays/feedback, three repeat cards present, pricing/meeting panels open, 2026 total 87 submitted hours, back navigation and no overflow/runtime errors. Browser saving as Rachel was deliberately not performed; canonical saves/year correction checked in isolation.
- [x] Full regression completed: 585 files, 5,353 passed, zero failed, five skipped. Fixed three first-run failures without weakening permission or photo-uniqueness checks; added three reader regressions.
- [x] Fresh scan (two existing warnings, no Critical), automatic build OK, applied prerequisites and zero unfinished email jobs checked at 22:36 UTC. Explicitly approved publishing requested for smart-stay-support.lovable.app; deployment completion not confirmed. Existing dependency advisories remain unchanged.

## Active Owner year-round build (Emily, Dec 8)
- [x] Emily approved `active-owner-year-round`. Rechecked live function hashes and absence of package objects. Corrected stay-reader projection, pricing-backfill membership/schema references, variable ambiguity, preflight hashing and release-notice suppression; no live application or publishing.
- [x] Applied approved package as 0410 after synthetic preflight/apply/repeat-save/correction/evidence/guarded-undo rehearsal. Live readback: three open essentials Tasks each link two cards, three pending appliance verifications, nine N10/six A14/eight A66 unlocked cards, two new readers, audit row and zero package notices. No publishing.
- [x] Checked notices, Rachel’s read-only portal, six affected real homes, existing records and approved plan. Live IDs rechecked before staging.
- [x] 1. Meeting guidance plus six-home repair package applied after approval: open genuine Select essentials list steps on Buckland, Daniel Court and E 153rd; pending verified existing-appliance alternatives on Foxtail, Fitzgerald and W 104th. No staff step auto-complete.
- [x] 2. Preview code and staged SQL for repeatable monthly guest, monthly pricing and after-stay reviews over canonical save/history; preserve one-time cards, actual hours, source context and explicit series close. Live card changes applied as 0410.
- [x] 3. Preview code and staged owner-safe readers for Work at your home and Stay records; dedupe linked Ticket/work-order pairs, keep clean/review states distinct, guard membership/files and preserve home/back context. Live readers applied as 0410; browser verification remains incomplete.
- [x] 4. Preview code and staged save/history changes keep optional logging open after Dec 31, allocate hours by actual work-date year and show separate yearly totals without resetting 2026 or inventing a later target. Live persistence applied as 0410.
- [x] Full regression completed with 5,353 passed, zero failed, five skipped. Rachel's actual read-only preview passed desktop/phone; canonical save/correction/undo tested in isolation. A browser save as a real homeowner remains unverified and was not performed on Rachel's records. Emily separately approved publishing after the suite passes.

## Active Owner meetings and opportunity hours (Emily, Dec 8)
- [x] Audit Rachel Ramsey's 54-card portal view: all 57 released cards are on her plan; two are already covered and one internal setup card is hidden. Reconciled 35 completed cards, 86 actual hours, the 100-hour target and the 201-289 estimated library range.
- [x] Six optional day-one meeting cards and the two predecessor replacements applied after approval; current live definitions and Rachel’s real read-only preview checked Dec 8.
- [x] Weekly repeat history/count/time and explicit owner/staff end applied after approval. Rachel’s empty-series form checked read-only; no real owner save claimed. No calendar end date.
- [x] Standard, Local and Acquisition meeting cards deferred at Emily's direction because those owner portals are not built.
- [x] Stage `active-owner-meetings` with preflight, exact undo, isolated practice, post-apply audit and checksums; no live cards, hours, messages, schedules or publishing changed.
- [x] Emily chose existing and future homes; include current programs without rewriting completed history.

## Leadership Home (Emily, Dec 8)
- [x] Replace Admin/Director personal-work Home with read-only team health, important Operations issues, Onboarding schedule/setup and Active Owner details using existing sources and authority. PCs keep their simple work Home.
- [x] Verify real signed-in desktop/phone data, shared ticket drawer, Team A/B links, detail return to Home, refresh and unavailable states; 41 focused regressions pass. No live edits, sending or publishing.
- [x] Full suite covered 579 files: 5,323 passed, five skipped and one new unavailable-symbol wording failure; corrected that symbol and reran its entire batch plus Home/navigation (142 passed, zero failed). Reconciled suite: 5,324 passing tests, five skipped. Automatic build/typecheck OK.

## Project monitoring fixes (Emily, Dec 8)
- [x] Outlook moved-message notification: existing mailbox-wide intake recovery verified with moved-ID, duplicate, provider-failure and switch/start-line tests. 60 affected tests pass; code is not published. Monitoring finding resolved as fixed.
- [ ] Arrival missing-clean closure: confirmed UI block; awaiting approval of the explicit missing-clean acknowledgment exception. Existing unapproved clean and failed reads remain blocked.

## Operations finish (Emily, Dec 8)
- [x] Continuation code: restore shared Oversight table, PC email-lead entries, reviewed page guides and claim-drawer help.
- [x] Final layout: Claims scroll is contained within the table; signed-in desktop (1280px) and phone (390px) show no page overflow and real claims open/close correctly.
- [ ] Acceptance: live incoming email needs publishing approval; Claims/Coverage/lead browser saves and real-PC walkthrough remain for Roms and a Supervisor tomorrow. Checklist prepared; no calendar booking.
- [x] Oversight on-time bulk credit: dropped by Emily Dec 9; no button to build. Preserve automatic completion evidence and scorecard capture (BN10).
- [x] Applied operations-november-backlog: 674 archived, two restarted preserved, retained-field fingerprint and 674 history lines verified.
- [x] Applied operations-immediate-shift-handoff, operations-inspection-reviews and operations-email-leads as 0408; exact approved function bodies and ACLs read back.
- [x] Remove duplicate ticket action and Claims/Oversight sub-tabs; compact Coverage with one Dates input; retain people management without tabs.
- [x] Add distinct Operations email-lead category to existing intake; preserve Direct Booking category, deduplication and gates. New code is not published.
- [x] Remove old outside-Resolve closure shortcut. Do not fabricate on-time scorecard facts (BN10); replacement requires an evidence-backed decision.
- [x] All-portal current-page guide review completed; incorrect context and URL keys corrected. Real save and phone acceptance remain above.
- [x] Complete suite: 5,311 pass, 5 skip, 0 fail across 577 files; automatic build/typecheck OK. Tests run in fresh two-worker batches to avoid memory interruption.
- [ ] Cleaning creation coverage from the prior pass remains unverified; no new automation or backfill performed.
- [ ] Publishing approved by Emily Dec 8: request deployment after Claims layout and safety checks; deployment completion remains separate.

## Operations workflow rebuild (Emily, Dec 4)
- [x] Applied `operations-team-b-creator-owner` as 0405 after checksum/live-definition preflight; read back the creator rule and wrote the audit entry.
- [ ] Turn on the existing Breezeway send flow in the Team B ticket panel and New ticket form; stage the ticket-only guard with undo/practice, then make one approved test send at the verified Fitzgerald practice home and delete that test work order immediately after readback.
- [x] Stage `operations-arrival-team-a-visibility`: Team A arrival/booking list and guarded shared reader, exact undo/preflight/checksums/isolated permission tests. Live reader/policy unchanged and new functions absent verified.
- [x] Applied `operations-arrival-team-a-visibility` as 0404 after exact approval; live records, owners and switches unchanged, 69 focused tests passed, signed-in Admin list/detail checked. Real Team A/Team B sign-ins and phone visual verification remain unclaimed; isolated role tests passed.
- [x] Guest reviews first pass: shared list/count, newest first, seven-day closed retention, real review Open into exact existing routine form, shell Back and desktop/phone checked.
- [ ] Guest reviews remaining: two independently saved steps, explicit No maintenance item and guarded close, canonical review-to-ticket prefill/link/history and round-trip. Existing write action lacks these semantics; stage the canonical extension before enabling writes.
- [x] Read the complete uploaded Operations spec, render the mockup, inspect current Home/Queue code and live ownership/routing records, and reproduce the 102 versus 455 counts in signed-in preview.
- [x] Emily approved the uploaded spec over T6/T15/T18/C4/C6/T14/BN10 and approved simplifying Home (Dec 4). Live changes and verification sends remain approval-only.
- [ ] Replace remaining named Operations pages and shared frame in spec order; retain canonical records/actions and Team A access, not parallel workflows. Home compact header and Team B single-table first pass completed; remaining scope listed in docs/operations-rebuild-status.md.
- [x] Routine Work/arrival continuation: four cards, four saved-answer page and list, Admin desktop/phone rendering; 61 focused checks including 12 isolated apply/undo tests.
- [x] Applied `operations-arrival-four-steps` after exact approval as 0403; canonical closure, answer history and newest-clean reminder release installed. Exact SQL body parity, ACL/readiness and unchanged prior records/owners/switches verified; 28 focused tests pass. Real guest completion not performed. Team A read projection, per-stay guidebook/lock facts and Playbook remain unfinished.
- [ ] Stage the other required database changes with preflight, exact undo, isolated practice and checksums; no application or external sends without explicit approval.
- [x] Reconciled all stale/full-suite failures: 5,311 pass, 5 skip, 0 fail across 577 files. Shared table restored instead of weakening its contract; clocks and authority checks retained.
- [ ] Verify all 36 spec items, all-portal page guides, desktop/phone flows, regression suite and preview checks; provide element-by-element report. No publishing.

## Group 4 finish: template checklist, after-stay blocks and extension check-ins (Emily, Dec 3)
- [x] #26 marked resolved with one history entry after Emily accepted the existing template-step checklist.
- [x] #83 booking 19343769 has `pet_hint=true`; signed-in After-stay blocks shows Cozy Contemporary with pets and its 2 day block in place. Ticket marked resolved with one history entry.
- [x] Reuse the existing OwnerRez booking/block sync and Routines navigation for one extension check-in list; no Notion tracker import or duplicate booking/block store.
- [x] Record two-week outreach, follow-ups, extension outcomes, block changes and supervisor closure with staff attribution and append-only history; guest messaging stays manual in OwnerRez as Emily chose.
- [x] Stage `docs/pending/extension-check-ins/` with live preflight, isolated apply/undo practice, undo and checksums; apply only after exact `Approved: apply extension-check-ins`.
- [x] Full suite 5,184 pass / 5 skip / 0 fail. Applied as migration 0400 after exact approval; readback and audit row done; signed-in desktop/phone list shows 16 holds. No live save made by agent. No publishing.

## Group 3: Team Profiles & Roles (Emily, Dec 2)
- [x] Read help tickets #40 and #48, map their requests to existing profile and role controls, and avoid duplicate paths.
- [x] #40 share the five current Onboarding roles across step/project editors and team pools; preserve one Designer and vendor Stager.
- [x] Add optional Preferred contact method choices Email and Phone to team profiles, sharing the assigned person's saved work contact details with homeowners.
- [x] Stage `docs/pending/team-profiles/` with preflight, isolated practice, undo and checksums; no live application yet.
- [ ] #48 stays open for `Approved: apply team-profiles`, then signed-in preference save/readback. Mark #40 resolved after full-suite verification.

## Group 2: Onboarding project database and budgets (Emily, Dec 2)
- [x] #52 complete the 12-column filterable, sortable project table; Project Managers and Designers see only their assigned homes, with Onboarding Managers retaining all homes.
- [x] #53 verified all 13 Budget & Invoices fields and invoice-status updates in the isolated save test; live Fitzgerald shows all fields and 12 Edit controls without a save.
- [x] #64 compared the uploaded specification and clickable board; the latest 12-column request intentionally replaces its original five-column table.
- [x] Stage and apply `docs/pending/onboarding-home/` after exact approval; preserve live values and history.
- [ ] Resolve #52, #53 and #64 as requested, with one status-history line each, after the full suite; no publishing.

## Automatic Active Owner card unlock and Fern Ave cleanup (Emily, Dec 1)
- [x] Reuse the card already linked to an onboarding Task; unlock it and keep its catalog title and description instead of creating another card.
- [x] Remove the staff title input and the alternate custom-title server call.
- [x] Stage `owner-card-unlock-fern` with preflight, isolated apply/undo practice and exact Fern IDs; apply only on exact approval.
- [x] Verified 5,119 passing tests, 5 skipped, 0 failed across 545 files; preview build passed. Applied as migration 0393 after exact approval and read back the original card, archived duplicate and moved send record. No publishing.

## Help ticket 86: staff response files (Emily, Dec 1)
- [x] Reuse the shared upload queue and owner message history for staff feedback files.
- [x] Show response files with view and download controls in the existing owner conversation.
- [x] Stage `owner-response-files` with preflight, isolated apply/undo practice and checksums; apply only on exact approval.
- [x] Verified 5,123 passing tests, 5 skipped, 0 failed after one unrelated timing-order test and its original batch passed on rerun; preview build passed. Ticket #86 remains new pending `Approved: apply owner-response-files`. No publishing.

## Group 1 (Emily, Dec 1): clean build, no duplicates
- [x] #68 one list of six stage names on every plan view; old phase labels map into the six.
- [x] #32 one closing/access save path; Pre-Close stays tied to closing; Active Owner homes use the existing automatic start.
- [x] Re-anchor the one affected Pre-Close Task at 624 Daniel Court to planned closing minus 6 days.

## Full suite and publish readiness (Emily, Nov 26)
- [x] Diagnose and correct the six failures against approved rules; rerun affected tests without changing live data or publishing.
- [x] Complete Bun test suite passes in memory-safe batches; no live data changed.
- [ ] Publish waits for Emily's separate go-ahead after the fixes.

## One save per owner card and My history (Nov 25)
- [x] Combine answers, actual time and evidence into one canonical card save; demo plan-card save and edit verified.
- [x] Shared owner/staff history, totals and duplicate prompt verified with matching 15 rows on desktop/phone.
- [x] Owner-only duplicate removal: later copy archived, original and audit retained; demo-owner desktop/phone saves and archives verified, 11 isolated checks and 33 focused reader tests passed.
- [x] Owner menu and weekly-email history destination.
- [x] Stage, practise and apply authorized database package; 62 focused tests passed.
- [x] Use authorized existing demo homeowner: Saved 1.5 hrs + Docs link, phone edit, Added work and duplicate notice verified; Emily's staff list/totals matched.

## Shared simple staff Home (Emily, Nov 25)
- [x] Mount existing CoordinatorHome for all staff; plain leader Oversight link, no totals. Old components kept, reads/actions unchanged.
- [x] Emily checked at 1440/390: only header, Open Oversight and three sections; Home buttons 18 to 6, no 338/decision totals, no-team Take one empty. Seven tests pass. Approval reader/render path unchanged; Emily has zero pending personal approvals, so no approval action tested.

## Auto-assign by seat (Emily, approved ops-simplification)
- [x] Read live ticket source/team breakdown (205 open, 131 unowned); preserve exact undo.
- [x] Applied function as 0382; protected routing/alert fingerprint unchanged, 25 tests pass; automated demo 5139 assigned and archived.
- [x] Scheduled job 24 for Nov 26 14:00 UTC, sequential spread with audit IDs and self-removal; T15 updated. Future execution awaits scheduled time, not an unfinished implementation.

## Simple coordinator Home (Emily, Nov 25)
- [x] Coordinator-only My work, Take one and Hand off using existing reads/actions; leaders retain their Home.
- [x] Signed-in View as desktop/phone checked; Home buttons 9 to 6, 68 focused tests pass; booking panel and Prepare handoffs opened. No database, switch or publish changes.
- [ ] Actual Team A/B Take and handoff mutation verification waits for a writable coordinator session with matching work; View as is read-only and has no Team A/B identity selector.

## Quiet hold check (Emily, Nov 25)
- [x] Read all real open tickets and reproduce the existing Home calculation before/after; C and D both empty, no live data update needed.
- [x] Confirm ordinary tickets are not quieted by import_hold; skip D as instructed and preserve every existing rule.
- [x] Record the empty changed-ID list, exact no-op undo, preflight, isolated no-op practice and counts in docs/pending/quiet-hold-backlog. No switches changed or publish.

## Operations simplification (Emily, Nov 25, approved ops-simplification)
- [x] Withdrawn by Emily Dec 9. Do not apply this old package or resume its failed practice. Retain staged files and historical checks; later Operations rebuild governs the current backlog, Queue and Home work. This does not claim every remaining Operations-spec item is finished.
- [x] Keep guest-ready-type-links, database-priority-words and reported-issue-order-links on hold; none applied, no switches changed, no publish

## Operations cleanup (Emily, Nov 25)
- [x] 1 Lock icons across all named ticket lists; signed-in Oversight/Supervisor/Databases verified, Home via shared renderer/tests
- [ ] 2 Preview wiring complete; waiting on Approved: apply guest-ready-type-links
- [ ] 3 Waiting on Approved: apply database-priority-words
- [ ] 4 All issues verified in shared panel; atomic linking waits on Approved: apply reported-issue-order-links
- [x] 5 Hide onboarding homes from Home and Needs you now, keep real carry-over links; tests pass
- [x] 6 Team B 140 equals five tabs 73+13+0+0+54 in signed-in preview
- [x] 7 View lock targets profile access section; target scroll verified, direct click test incomplete
- [x] Preview builds/typecheck pass; 37 focused tests and 16 isolated package checks pass; no publish or switch changes
- [ ] Complete full-suite before/after comparison: baseline timed out in a later batch; not completed this turn

## Delete property (Admin, Nov 24)
- [x] Update H9 with the approved onboarding-only exception
- [x] Preview menu/server checks and staged items 1-7 without widening is_director; full behavior awaits application
- [x] Stage property-delete with preflight, isolated practice, undo and checksums
- [x] Read-only list of the two homes passing the specified safety checks, with creation details
- [x] Focused authority/lifecycle/safety/atomic audit tests: 39 passed; existing property-page tests: 40 passed
- [ ] Item 6 exact file removal: blocked by external-storage transaction limitation; reviewed removal contract needed
- [ ] Live deletion/full-schema practice: blocked by unapproved staged action and unresolved linked-history/file handling; no apply or publication

## Proof that it saved (Admin, Nov 17)
- [x] H1-H3 homeowner Saved messages, Completed proof, Your hours
- [x] T4-T6 team Saved messages, Done by [role], Done recently
- [x] T7 home team (PM, Utilities, Task assignees) read homeowner answers (replaced by T8)
- [x] T8 every staff member reads every homeowner answer and its files, read only
- [ ] Home's Property Coordinator reading answers: waiting on how a home's coordinator is recorded (no per-home record exists)
- [x] No "Overdue" on finished homeowner items

## Shannon Linder duplicated hours (Admin, Nov 21)
- [ ] Part 1 link 32 repeats: staged docs/pending/shannon-hours-links, waiting on "Approved: apply shannon-hours-links"
- [ ] Part 2 Edit and Add more for hours: docs/pending/homeowner-reopen rechecked, waiting on "Approved: apply homeowner-reopen"
- [x] Part 3 screen: Save disabled, "Saving...", "Already saved." shown; [ ] server guard staged docs/pending/hours-double-save, waiting on approval (after homeowner-reopen)
- [x] Part 4 "Update that one instead?" question on new logs

## Onboarding notifications and escalations (Nov 22)
- [x] Owner tasks notify only the home's Project Manager (applied 0367 Nov 22)
- [x] No notice when completing a task you created (already true; practised)
- [x] Director of Onboarding notified only for: tasks they sent, escalations, PM hand-added tasks (applied 0367)
- [x] Daily 8 AM local reminder (built; starts once staged change applied and published)
- [x] Escalate button on owner cards (shows once staged change applied)
- [x] Escalations list above the task list (shows once applied)
- [x] Each escalation: email + in-app to Director of Onboarding (applied 0367; email sends to test inbox after publish)
- [x] All onboarding emails only to the test inbox until the setting is removed

## Owner weekly updates and onboarding tour (Nov 22)
- [x] Replace task-written weekly update card with three templated updates (Closing +7/+14/+21, 9 AM local, business days) — built in preview; DB applied Nov 23 (0368); Active Owners portal + email (Nov 23); real sends wait on Emily approving removal of the test inbox; publish waits on Emily
- [x] Portal for Active Owners, email for others, PM reply-to and copy, logged on owner tab (preview)
- [x] PM preview the business day before with Edit / Hold (preview)
- [x] Call or Email on owner tab fills the matching template (preview)
- [x] Owner tab prompt at 6 days since last update (preview)
- [x] Tour step 27 wording; tour on for onboarding team (preview)
- [x] No owner sends while testing; read back scheduled updates per home (preview)

## Onboarding filters, search and views (Nov 22)
- [x] One Filter button opening a selection panel (My Tasks and Project Database, preview)
- [x] My Tasks search: task text, task type, assignee role, tag; same search in project task list (preview)
- [x] Task type filter (Utilities, Designer...) (preview)
- [x] Saved named views per person; Group by home saved per person (applied as 0369, Nov 23)
- [x] Kanban view for one property, picked from a dropdown (preview)
- [x] Project Database columns per person: drag/show/hide and Stager column, saved per person (applied as 0369, Nov 23)

## Onboarding Breezeway work orders (Nov 22)
- [x] Description arrives as the work order's instructions (new sends); list open ones sent the wrong way
- [x] Task done once its work order is created; shows Breezeway status (staged: onboarding-work-order-done, needs mark-done-breezeway first)
- [x] Reopen with reason when canceled or past date unfinished (staged)

## Onboarding utilities and checklist cleanup (Nov 22)
- [x] Utilities tasks no longer show "Property and equipment facts"
- [x] Utility cost box labelled "Estimated monthly cost"
- [x] Cost segregation step off the plan + 8 open copies archived (applied Nov 22, migration 0364)
- [ ] Notion Utility Property Matrix import: blocked. The Notion tables holding providers, account numbers, logins and Property IDs are not shared with the Resolve Notion connection

## Roles apply, no proof, homeowner answer review (Nov 22)
- [x] Apply onboarding-roles-attach (Designer and Onboarding Manager only; Project Manager and Utilities left for the Director)
- [x] O7/O8 changed: no proof on screens and in app saves
- [x] No-proof database part: practice re-run, applied 0365 Nov 22
- [x] Owner completions page put back as before the last build
- [x] My Tasks My homeowners: unreviewed answers with task name, answer, Reviewed button (shows once applied)
- [x] Collapsed Reviewed list with who and when; new owner answer returns it (shows once applied)
- [x] Review database change: applied 0366 Nov 22

## Approvals and Daniel Court instructions (Nov 22)
- [x] Apply mark-done-breezeway (0362)
- [x] Apply onboarding-work-order-done (0363)
- [x] Apply cost-seg-removal (0364)
- [x] Write Task text into the 5 Daniel Court work order instructions in Breezeway (docs/pending/daniel-court-instructions)

## Breezeway work order correction (Nov 22)
- [x] Instructions box fills with the Breezeway template's own instructions; editable; sent exactly as in the box
- [x] Task step guidance never written into Breezeway (work order section and vendor dispatch panel)
- [x] Sent work orders show their instructions as Breezeway has them now
- [x] 5 Daniel Court work orders put back from before.json, read back
- [x] Done on send and reopen when late or canceled unchanged
- [x] Property page review draft: all staff see full utility account numbers and logins; never owners or vendors

## Active Owner enrollment fully automatic on every path (Admin, Nov 23)
- [x] 1a Add property step 3 for everyone who can add a home
- [x] 1b Owner Type set to Active Owner on any save enrolls, any role, as the saver
- [x] 1c Start onboarding / scope change with the module enrolls fully
- [x] 1d Owner Type label and module kept in step on save
- [x] 2 5 minute safety net (existing five-minute job)
- [ ] 3a-3d Missing details never block; Needs you now items (3c waits on a decision: program cannot go live without a closing date)
- [ ] 4 Staged ao-module-sync for 3400 N Fern Ave and 624 Daniel Court (waiting on "Approved: apply ao-module-sync")
- [x] 5 Tests, practice on demo data, read-only check of the 8 live homes, AGENTS.md rule
- [x] ao-auto-enroll database prerequisite applied on Dec 10 approval (0411/0412); signed-in originating save verification remains open in the Dec 10 section.

- [x] property-delete-fix applied (0373); 123 test deleted.
- [ ] property-delete-fix2: 5253 Trace deletion is ON HOLD per Emily Dec 9. A working deletion fix is not approval to delete this home; explain the original request first.

## Change 1 of 5 (Nov 24): Guest-ready standards, locked due dates, ticket panel, New ticket
- [x] Preview build (page, lock UI, P1-P3 words, Ticket type, panel buttons, New ticket)
- [ ] Apply ticket-due-date then guest-ready-standards (waits on Emily's approval words)
- [ ] Change 2 of 5: Team B view (waits; questions answered Nov 24)

## Canonical homeowner email and separate template libraries (Nov 30)
- [x] Use canonical homeowner contacts for recipient autofill and merge fields; valid co-owners optional CC.
- [x] Add Onboarding Email Templates tab with stage filtering and separate Operations library under Playbooks.
- [ ] Database-level department boundaries staged with preflight/undo and passing isolated practice; waits on "Approved: apply email-template-libraries". App library reads/writes enforce department access now.
- [x] Verified signed-in desktop/phone Task autofill, template lists and Introduction editor; 62 related tests pass. No sending or publishing.
- [x] Confirmed Onboarding template editing stays with Directors and Admin, not Project Managers.

## Group 4 (Dec 3)
- [x] #78 Team Queue and Oversight show every column (urgency, ticket, property, issue, owner, due)
- [ ] #79 Ticket number format #5262-1226: main screens done; alerts, emails and smaller screens still show plain number (alerts need staged DB package)
- [x] #18 Departure Review: add photo upload, Breezeway clean/photo link, notes, Create ticket (keep Departure Review, no retired reviews)
- [ ] #26 Task view options and "Module" meaning (needs options)
- [ ] #83 Cleaning block list and 2-week stay tracker (needs scoping)

## Logic and Automations (Dec 3)
- [x] Phase 0 inventory review (.lovable/reviews/automations-inventory.md)
- [x] M6 updated: all Directors edit (Dec 3)
- [x] Bonus/scorecard rules: COO, CEO, Admin only
- [x] Show/hide switches: separate collapsed Page settings group
- [x] Phase 1 page built (list, status, last run, switches, details)
- [ ] Phase 1 database part staged: waits on `Approved: apply automations-list`
- [ ] Phase 1 later: what each rule created this week; per-rule permissions (Admin sets)
- [ ] Phase 2 builder + migration
- [ ] Phase 3 formula fields

## Rachel / Active Owner year-round work (Dec 8)
- [x] Four card unlock rules applied for all Active Owners (Dec 8)
- [x] Repeatable ongoing cards, owner records and work-date year totals applied in approved 0410. Real-source reviews remain unavailable until a home has feedback/stays. Six-home repairs are applied; genuine staff work and appliance evidence remain pending, not auto-completed.
- [x] Plan: owner-safe maintenance Tickets/work orders and confirmed per-stay cleaning; Rachel needs more than fourteen actual hours to pass 100. Prepared .lovable/reviews/active-owner-year-round.md; implementation not claimed.

## James Almario reports (Dec 9)
- [x] Arrival check: Requirements link now opens the clean before this stay (was a future turnover)
- [x] Arrival check: previous clean now ignores cleans scheduled after the arrival
- [x] Arrival check: removed "Connection not reported"; step says to check the lock app
- [ ] Arrival check: Guidebook link — no home has one saved (0 of 174); link to add it added; links need entering
- [x] Leads: "Resolve: direct booking" emails stay in Direct Bookings (Emily, Dec 9); tell James to look there and tag with "Resolve: direct booking", not only P1

## Dec 10: Owner-managed service cards (A67 to A72)
- ao-owner-managed-services APPLIED Dec 11 (0413); verified, no notices; publish not done.
- Open decisions: P05/N13 wording and onboarding pest/lawn staff steps for Active Owner homes; vendor+deals one card; garden yearly or once.

## Help ticket #87 (Dec 14)
- [x] My Tasks Home details filters built
- [x] Calendar view on My Tasks (handoff flags, drag to reschedule, same filters); not published

## Operations Fix 2 of 3: arrival checks and Team B reviews in one pass (Dec 15)
- [x] 1. Arrival list: Today, Coming up, Done today, time left per row (Coming up fills once `docs/pending/ops-fix-2-arrival-upcoming` is approved and applied)
- [x] 2. Step 1 last clean with no age limit, Open in Breezeway, no-clean wording and check
- [x] 3. Step 3 hidden recurring work orders, Admin tools list, auto check
- [x] 4. Step 4 wording, guidebook warning removed
- [x] 5. Close in one tap, Done, on time / Done, late; tested on the 9211 Fitzgerald test check
- [x] 6. Looks good approves the Breezeway work order; tested once at 9211 Fitzgerald Dr (approved)
- [x] 7. Overdue chip, Due today only today, faster Team B load
- [x] 8. Cleaning reviews: cause fixed in code; real homes switch turned on Dec 15 6:02 PM Central at Emily's approval, new departures only (reviews start after publish)
- [x] `ops-fix-2-arrival-upcoming` applied Dec 15 (migration 0426), Coming up shows 16 check-ins
- [x] Fix 2 published Dec 15 after the full run passed (5,462 pass, 0 fail)

## Operations Fix 3 of 3: one place and one way for each job (Dec 15)
- [x] 1. Team A queue on the Team B page design (four tabs, Team A tickets only, overnight Direct Bookings banner on top)
- [x] 2. Leads: checked live, every lead is already a Direct Booking request (7 Open, 1 Waiting on the partner, 55 Expired by Fix 1), so no move was needed; Leads menu entries removed, /leads and /leads/options-sent redirect; any future plain email lead shows in Direct Bookings as it is (Emily: "Show them as they are")
- [x] 3. One New ticket form at /new-ticket, old addresses redirect, 11 types, 157 live homes with address search, Send Breezeway work order now kept; One touch removed (Emily, Dec 15)
- [x] 4. Home booking request row opens the request itself
- [x] 5. Wording fixes on coordinator pages
- [ ] Not tested: creating a real ticket from the new form (no ticket was created on live data)
- [ ] Publish Fix 3 needs Emily's approval

## Help #89 and #92–#94 (Emily, Dec 16)
- [ ] Verify #89 Closed with attributed history and no email.
- [x] #92: point the response step to OwnerRez using the existing booking link; never post responses.
- [x] #93: rating filter, not forced low-rating-first sorting; highlight below-five ratings.
- [x] #94: OwnerRez link only, per Emily; no private-feedback storage or live review edits.
- [x] Check desktop/phone and focused tests; draft replies to James. Leave #92–#94 open and do not publish.

## ARHA Weather Watch (Emily, Dec 16)
- [x] Rules, scan, Telegram destination checks, Admin panel on Integrations, private status tables (draft only, migration 0429)
- [x] 46 tests on made-up homes and events pass; database send-once and access rules checked in the draft; three practice scans read live NWS and OwnerRez and sent nothing
- [x] Schedule weather-watch-scan every 10 minutes held in the draft (starts only when the draft is accepted)
- [ ] Waits on Emily: add secret ARHA_WEATHER_TELEGRAM_BOT_TOKEN (Project Settings, Secrets)
- [ ] Then, as Admin on Integrations: Verify bot and group, Send test message, Turn sending on. Not tested: real Telegram calls (no token yet)
- [x] Action-first Telegram posts (Emily, Dec 17): what to do, when, which homes; one post per event, silent edits, quiet routine weather; no database change; made-up fixtures only, nothing sent
- [ ] Accept the draft to bring Weather Watch into the app; publish needs Emily's approval

## Homeowner history fix (Emily, Dec 31)
- [x] Build and test: every edit keeps the opportunity, links and files; Home and My history show title, what was asked, links, named files and notes; hours report lists each entry's links and files
- [x] Practice on a private copy of the real entries; undo checked
- [x] Applied Dec 31 after Emily's approval: 0432_homeowner_history_fix, then 23 repaired entries (16 November links, 7 restored versions), 23 audit rows; Ramsey still 72 current entries and 122.33 hours; repair guard confirmed no notices, emails, chat, answers, hours, dates or wording changed
- [ ] Publish the homeowner history fix: waits on Emily's separate approval
- [ ] After release: check as Rachel and Mike that links and older files open

## Ramsey duplicate hours (Emily, Dec 31)
- [x] Archived only eight confirmed Nov 23–24 repeats, audited and recoverable; kept Nov 28 and every other entry/link/file unchanged. Live 64 entries / 109.75 hours. Zero homeowner notices/emails.
- [x] Checked published Home and My History as Rachel; privately built CSV/PDF with writes blocked: 64 activity rows, 109.75 hours, kept original links. No publishing.
