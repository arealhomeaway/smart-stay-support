# Outlook conversation duplicate prevention

Staged only. Apply only on **Approved: apply outlook-conversation-dedupe**.

Two distinct messages in Michelle's conversation were created concurrently before either mailbox event had a saved record. This package serializes message and conversation creation inside one transaction, saves the record and email history with a durable receipt, and reuses the same record on crash/retry or moved-message recovery. Ordinary sequential thread linking and Outlook categories remain unchanged. Direct Booking emails still enter Direct Bookings.

No existing requests are merged, archived, deleted or re-notified. In ambiguous existing conversations, use the most recently created matching record, consistent with the existing thread lookup. Different mailboxes, test mode and record kind are isolated. Emails without a conversation ID are deduplicated by message identity only.

Run preflight, then apply.sql atomically after approval. Practice includes `src/lib/__tests__/outlook-conversation-dedupe.test.ts` and `src/lib/__tests__/outlook-conversation-native.test.ts`. The native test uses two independent connections on a private temporary Unix socket, observes actual advisory-lock contention, confirms one request/two messages/two receipts, then replays without a duplicate. Native practice passed Dec 12. No real mailbox or app rows are touched. Application code requires this function: do not publish before application. Undo disables access and retains all receipts/history; restore the matching app version before resuming old intake. The old race returns if old code resumes.

## Dec 14 application
Emily approved the named package. Applied as 0417 after current live preflight. Readback recorded in docs/dec14-approved-work.md. No publishing or new external sends.
