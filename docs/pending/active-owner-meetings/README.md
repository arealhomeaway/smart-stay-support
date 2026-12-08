# Active Owner meeting cards

Status: applied Dec 8 2026 as migration 0409 after approval. Post-apply audit: 6 cards released, A31/A33 retired, 54 open plan rows on 9 homes, no notifications or emails, clock and file-save functions unchanged.

Approval required: `Approved: apply active-owner-meetings`

## Scope

- Add six optional Active Owner meeting cards: A60 Intro meeting, A61 Co-Host Collaboration, A62 Post-Handoff, A63 Pricing, A64 Weekly check-ins and A65 MTR Transition.
- All six use `anytime` and no staff lock. They are open on day one, with no deadline, reminder, takeover or automatic close.
- Meeting scheduling remains in email. Owners record actual time and notes after the meeting.
- A60, A61, A62, A63 and A65 are one-time cards. Saving moves them to My History through the existing card path.
- A64 is the only repeatable card. Each save retains a separate time and history entry while the card stays open. The owner sees the current check-in count and total actual time. Selecting `This was our last check-in` closes it. Admin or the Onboarding Director can also close it from the home plan after confirmation.
- A64 has no automatic calendar end date. Its internal repeat rule is `weekly_manual_close`.
- A31 Handoff meeting and A33 First confirmed booking meeting are retired, not deleted. Their live versions and all nine plan rows per card were captured as untouched. The plan rows are marked replaced and their empty owner items archived.
- Existing scope is all nine enabled homes in seven active programs: eight real homes and one demo home. Every currently included Active Owner home is enabled. The package does not turn any switch on.
- Future homes use the existing enrollment and plan writer. The six `anytime` cards evaluate to `open` at both onboarding and operations stages.
- Standard, Local and Acquisition meeting cards remain deferred until those owner portals exist.

## Safety

- Uses the canonical `private.ao_add_plan_card` writer and existing save, edit and portal functions.
- No other missing plan cards are backfilled.
- No automation settings, schedules, ownership, clocks, notifications, email or external sends are changed.
- Backfill runs inside the existing owner release batch guard. The isolated practice verified no notification on any new meeting card.
- `ao_process_clocks` and the file-aware `ao_submit_card(uuid,jsonb,jsonb)` overload are not changed.
- The new close-series function checks caller identity and home membership before returning card state. Owners must have a saved check-in. Staff closing uses the existing Active Owner editor authority.
- Closing writes the plan completion, owner-item state and an attributed audit entry in the same transaction.

## Files

- `up.sql`: schema metadata, six cards, untouched predecessor replacement, existing-home backfill, repeat-save and manual-close rules.
- `undo.sql`: exact captured function restoration and removal of the new cards and metadata. It refuses to run after edits, answers, time entries, messages, notifications, completion or expiry on a new card.
- `preflight.sql`: read-only drift, history, permission-relevant function and package-state checks.
- `audit.sql`: read-only post-apply counts, notifications, access and unchanged-function fingerprints.
- `practice.sql`: isolated PostgreSQL schema and fixtures.
- `live-capture/`: exact live function definitions used for practice and undo.
- `CHECKSUMS.md`: final package hashes.

## Apply order

1. Re-run `preflight.sql` and compare every file hash with `CHECKSUMS.md`.
2. Apply `up.sql` only after the exact approval above. The migration runner manages the transaction, so omit its outer `BEGIN` and `COMMIT` lines when submitting.
3. Run `audit.sql` and confirm six released cards, all new plan rows open, no new-card notifications, and unchanged clock/file-save/private-writer fingerprints.
4. Keep `undo.sql` available. Do not force it past its activity guard.

## Verification completed before staging approval

- 10 isolated database tests passed with 59 assertions: six-card scope, current and future homes, owner portal fields, repeat entries, edit protection, owner close, staff close, unrelated-owner refusal, ordinary one-time cards, no automatic end, notification suppression and exact undo.
- 29 focused Active Owner helper and screen tests passed.
- Typecheck passed.
- The live database was read only. No package SQL was applied and no email or notification was sent.

## Rachel Ramsey and hours audit

- Rachel has all 57 currently released, non-retired pre-change library cards on her plan. No released card is missing.
- Her portal's 54-card count excludes two already-covered cards and one internal setup card.
- She has 35 completed cards and 86 current verified hours. One superseded one-hour entry is excluded from that total.
- Her current program target is 100 hours, so 14 actual hours remain to that target.
- The released pre-change library estimate range is 201 to 289 hours. Estimates are planning values, not proof of time worked, and remain hidden from screens. No hours were padded or changed.
