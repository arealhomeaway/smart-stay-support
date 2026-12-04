# Applied after exact approval

Approval: `Approved: apply operations-arrival-four-steps`.

Applied as `drizzle/migrations/0403_operations_arrival_four_steps.sql` to the shared live database. One transactional approval audit: `operations_arrival_four_steps_applied`, approving Admin actor. Original staged files/checksums remain untouched for exact undo.

## Checks

- Checksums and captured live definitions/ACLs matched before apply; wrapper and reminder trigger absent.
- 12 isolated apply/undo tests passed before apply; final 28 focused tests passed.
- All five applied function bodies match the approved package's SQL tokens; only formatting/comments differ. Transactional function-drift guard and audit were added around the approved statements.
- New wrapper and reminder trigger present; authenticated reader returns `four_steps_enabled=true`.
- Arrival snapshot unchanged: `676dcdd1c58a705f86ba7f537c8a37ca`.
- Ticket-owner snapshot unchanged: `75bce0148b8ded6d3c820917b3fd8deb`.
- Feature-switch snapshot unchanged: `fc398b979c40106e4b7f1c60f1e0b54c`.
- Counts unchanged: 80 open, 22 complete, 96 cancelled.
- No schedule statements included. Agent SQL cannot inspect scheduler internals; schedule readback not claimed.
- Signed-in Admin desktop/phone: four boxes visible, readiness marker true, unchecked real arrival cannot close; no runtime errors or phone overflow.
- No real guest answers/completion changed and no external sends performed. A separately authorized test arrival is still required for live save/reload/close verification.
- Published version not checked or changed.

Team A list/booking visibility is the next separately staged change, per Emily's Dec 4 answer; it is not included in this approved package.