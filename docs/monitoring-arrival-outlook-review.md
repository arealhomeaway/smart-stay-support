# Arrival and Outlook monitoring findings, Dec 8

## Checked
Current source, Project monitoring evidence, approved arrival specification and overrides, live arrival save/completion function bodies, and live feature flags. Both flags remain enabled, last updated Nov 16 at 12:09:06 UTC. No live record was completed, created or edited; no mailbox call, external send, subscription change or publication was performed.

## Outlook: corrected in source, not published
Finding `error_log_finding_6b175cfa2a58ddfe7f811489ba4f65e8` is confirmed. The webhook now delegates to `handleNotifications`, but that helper still acknowledged missing messages without recovery. A folder move can invalidate the supplied ID, and ordinary notifications do not contain the stable internet message ID.

`src/lib/email-intake.server.ts` previously skipped missing messages. It now requests one bounded, canonical mailbox-wide intake reconciliation after the batch if any message could not be read. The existing mailbox allowlist, category rules, activation line, intake switch, durable duplicate claims and reader limits remain unchanged. Recovery failures are recorded and thrown so the webhook does not return a successful acknowledgment for failed recovery. Existing scheduled recovery is unchanged.

`src/lib/__tests__/outlook-notification-recovery.test.ts` is new. It exercises the real message-reader 404 against a simulated provider, recovers the moved email to one saved Ticket, verifies repeat delivery does not duplicate it, recovers a Direct Booking, refuses intake while off, refuses historical mail, recovers thrown reads, and rejects failed provider recovery with an error record. All 60 affected tests across six files passed; automatic build log is OK. This is a simulated intake integration check, not proof of deployed real-email delivery. The finding was resolved as fixed after verification.

## Arrival: confirmed, decision required
Finding `d50eda4f-9b69-57bc-8a22-b9bd5e293557` still matches the source. Step 1 is disabled when the last clean is missing or unapproved, and all four saved steps are required for canonical completion. The live save action does not independently require a clean record.

The approved four-step wording requires the last clean to be closed and approved. Adding a missing-clean acknowledgment changes that rule; it must not silently award readiness credit without approval. The question sent to Emily asks whether to restore an explicit “No clean on record. Checked.” exception only after a successful clean-list read. An existing unfinished/unapproved clean, failed read, read-only view or closed check would remain blocked. No arrival code or database rule was changed. The finding remains unresolved while that decision is pending.