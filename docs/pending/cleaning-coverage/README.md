# Cleaning coverage

Staged only. Apply only after **Approved: apply cleaning-coverage**. No switch is enabled and no historical clean is backfilled.

- Completed ARHA Vacancy Cleaning gets one review per work order, with no guest, booking or stay dates invented.
- The existing Finished/Approved/Closed rule and real-home enablement/start-line stay intact.
- A saved reservation match wakes the canonical review creator; the same creator handles work-order arrival and duplicate checks.
- Existing reviews, routing, clocks, permissions and scheduled jobs are unchanged.
- Preview code preserves existing housekeeping evidence on refresh and refuses absence-based cleanup after incomplete reads or failed saves.

Practice uses a reduced-schema PostgreSQL copy. Activation is a separate approval: the live Cleaning reviews for real homes setting remains absent. Automatic matching remains disconnected; a bounded forward-only match/import path and finish-time provenance need a separate implementation before full cleaning coverage can be claimed. Vacancy scope is specifically ARHA Vacancy Cleaning, the template confirmed in live records; other housekeeping such as pool service and gifts is not reclassified.

Undo restores the captured creator and removes only the new trigger; reviews/history are retained. No owner notices, emails or Breezeway writes are added.
