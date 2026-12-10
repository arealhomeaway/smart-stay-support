# Outlook conversation duplicate prevention

Staged only. Apply only on **Approved: apply outlook-conversation-dedupe**.

Two distinct messages in Michelle's conversation were created concurrently before either mailbox event had a saved record. This package serializes message and conversation creation inside one transaction, saves the record and email history with a durable receipt, and reuses the same record on crash/retry or moved-message recovery. Ordinary sequential thread linking and Outlook categories remain unchanged. Direct Booking emails still enter Direct Bookings.

No existing requests are merged, archived, deleted or re-notified. In ambiguous existing conversations, use the most recently created matching record, consistent with the existing thread lookup. Different mailboxes, test mode and record kind are isolated. Emails without a conversation ID are deduplicated by message identity only.

Run preflight, then apply.sql atomically after approval. Practice is the isolated PostgreSQL test `src/lib/__tests__/outlook-conversation-dedupe.test.ts`; no real mailbox or app rows are touched. Application code requires this function: do not publish before application. Undo disables access and retains all receipts/history; restore the matching app version before resuming old intake. The old race returns if old code resumes.