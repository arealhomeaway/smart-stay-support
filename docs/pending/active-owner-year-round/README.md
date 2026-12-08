# Active Owner year-round

Status: applied December 8, 2026 as `0410_active_owner_year_round`. Nothing was published.

Emily approved application on December 8. The corrected package passed an isolated synthetic-schema preflight, complete apply, repeat-save/correction, evidence and guarded undo rehearsal before application.

## What approval changes

- Buckland, Daniel Court and E 153rd St each receive the genuine open template step “Select essentials list and modify for additional bathrooms,” assigned through the existing Project Manager role. Their linens and kitchen cards link to that step and remain locked until it is completed.
- Foxtail, Fitzgerald and W 104th St each receive a pending existing-appliance verification. The appliance card remains locked until an authorized editor records verification notes and at least one stored owner-shared appliance record or label photo.
- N10 becomes a monthly guest-feedback review, A14 an after-stay home review, and new A66 a monthly pricing review. Every session retains its own real month or stay, notes, files and actual minutes. One-time N09 and Pricing meeting A63 remain separate.
- N10 and A14 open on day one; real source records are still required when logging. A66 is added once to enabled real homes and to future plans.
- Owner work remains available after December 31. Hours belong to the actual work date’s calendar year; late entry does not move them. Zero-time saves retain their work date, and correcting timed work to zero supersedes the old minutes.
- New owner-only readers support “Work at your home” and “Stay records.” They do not create work, change status, contact anyone or expose guest names, staff names, private notes, spending or cleaner-pay details.

## Apply boundary

Run `preflight.sql` read-only first. It requires the exact captured function hashes and unchanged target rows. Apply `up.sql` only after Emily writes:

`Approved: apply active-owner-year-round`

Then run `audit.sql`. The package does not turn on a switch, complete a staff step, send an email, call Breezeway or change a schedule.

## Undo and practice

- `undo.sql` restores captured definitions and pre-change card/lock states. It refuses to remove homeowner activity, completed staff work, completed appliance verification, or a read/delivered notice.
- `practice.sql` is the isolated-fixture checklist. It must not be run against live records. The executable rehearsal is `active-owner-year-round-package.test.ts`, using `practice-schema.sql` and synthetic identities/homes. Membership and time-log dependencies are fixture implementations, not a complete copy of live triggers.
- `live-capture/` contains the exact pre-change function definitions used by preflight and undo.

## Verification completed before staging

- Preview typecheck and automatic build passed.
- 29 focused tests passed across six files, including prior-year work, separate year totals, correction totals, repeat sources and Ticket/work-order grouping.
- No full regression suite, browser walkthrough or live database practice has been completed for this new package.

## Approval-time checks and corrections

- Live function hashes match all eight captured public functions; A66, the backup and appliance-verification objects are still absent. All 15 N10/A14 plan rows remain locked. The application subsequently succeeded after these checks.
- Corrected the Stay records reader to project `photo_document_ids` before using it. Its isolated tests exercise real-stay filtering, clean versus review status, shared-photo selection, owner/co-owner access, Admin-only preview and home isolation.
- Corrected the pricing-card backfill to resolve each home through included `owner_program_properties`, rather than nonexistent `ao_home_plan_settings.program_id` and `owner_programs.included_in_goal` fields. Used an unambiguous variable for the new card ID.
- Wrapped both backfill release blocks in the existing `resolve.owner_release_batch` suppression flag and restore its previous value. This prevents the existing `notify_owner_of_review` trigger from creating notices that might later become emails.
- Replaced unqualified `digest` in preflight with PostgreSQL's built-in SHA-256 expression; the live extension function is not in the public schema.
- Complete isolated preflight/apply/unused undo passed, as did initial monthly zero-time save, late December work-date persistence, duplicate-month rejection, another monthly session, timed-to-zero correction, unrelated-owner refusal, refusal to undo homeowner activity, and appliance evidence completion. Fixed missing statement endings, the repeat-source variable ambiguity, self-receipt duplicate rejection and UUID-array undo restoration. Not every source/correction branch or live trigger has been mirrored.

## Live readback and remaining checks

- Three genuine essentials-list Tasks are open, incomplete and each linked to two cards. Three existing-appliance verifications are pending and their cards remain locked.
- N10: nine unlocked plan cards. A14: six unlocked plan cards. A66: eight unlocked plan cards on currently included, enabled real homes. No automation switch was turned on.
- The two new owner readers exist, the package audit row is present and zero package release notices were created. No external send or publishing was performed.
- 34 focused tests and one complete isolated package test passed separately. The full regression suite was stopped before completion; no full-suite pass is claimed. Automatic preview build passed after schema refresh.
- Signed-in Admin desktop/phone preview checks reached the new URLs but showed “No home is linked to your account yet.” The new pages therefore are not browser-verified against real records, and no actual homeowner save was made.
- `apply.sql` is the self-contained preflight-guarded definition reconstruction used for rehearsal. The applied migration preserves the same statements and behavior, with formatting condensed; `up.sql` retains the expanded definitions.
