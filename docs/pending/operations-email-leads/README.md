# Operations email lead contact
Approval: `Approved: apply operations-email-leads`. Not applied.

One caller-authenticated, RLS-enforced transaction records options/follow-up and one history line; next follow-up is exactly 48 hours later. It never sends email, rewrites Direct Bookings or changes their quote approval rules. The button records the team's external outreach, as the mockup specifies. Existing lead UPDATE authorization is retained, with no elevated fallback.

Compare preflight and checksum before applying; verify new function ACL and run isolated tests. Undo revokes the additive function, retains all contact history and lead data. Audit approval after application.
