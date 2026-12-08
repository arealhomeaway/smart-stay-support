# Active Owner year-round

Status: staged only. Nothing in this package has been applied to the live database and nothing was published.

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
- `practice.sql` is the isolated-fixture checklist. It must not be run against live records. The isolated package practice has not yet been run; only focused application/helper tests and the previous meeting-package isolated suite have passed.
- `live-capture/` contains the exact pre-change function definitions used by preflight and undo.

## Verification completed before staging

- Preview typecheck and automatic build passed.
- 29 focused tests passed across six files, including prior-year work, separate year totals, correction totals, repeat sources and Ticket/work-order grouping.
- No full regression suite, browser walkthrough or live database practice has been completed for this new package.
