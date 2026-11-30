# Verification, November 30, 2026

Checked current source, live database read-only, and signed-in localhost preview as Emily. Published version not changed or tested. No emails sent and no live template edits saved.

- 62 focused tests pass, 0 fail. Includes eight isolated PostgreSQL RLS application/undo tests. Original fixture rows and policies preserved after undo.
- Live preflight found zero mixed/unknown template scopes. Seven Onboarding templates and nine Operations templates remain separate in the app libraries.
- Desktop and 390px phone: 3361 E 153rd St S closing-email Task opened via its existing Choose an email template action. Primary recipient autofilled, greeting read Hi Cassidy, and missing homeowner name message absent. Valid program co-owner offered as unchecked CC; invalid canonical second-email value was not offered. Editor width has no overflow (phone client/scroll both 369px).
- Home Owner and Contacts email action autofilled the same canonical primary on desktop and phone.
- Onboarding Workflow Templates Email Templates and Playbooks Email Templates lists loaded; Onboarding Introduction editor opened on desktop and phone. Plan stages reflect live linked steps (Intake, Pre-Close, Ordering & Repairs, Setup & Staging, Preparing for Handoff, Handoff), not invented replacement stages.
- Live template save/readback was intentionally not performed. Isolated director update and Project Manager readback passed. Full suite not run.
- Database department-boundary package NOT APPLIED. Existing broad staff SELECT policy still exists; full direct-database isolation is blocked on explicit approval. The app server library refuses cross-department reads/writes now. Active program roster reads still honor existing membership RLS; ordinary staff can always use canonical co-owner contact fields, while additional program members remain visible only where existing access permits.

## Existing files changed
- src/lib/email-composer.server.ts: transitional contact reads replaced by canonical homeowner binding, first-name and co-owner data shared across record contexts.
- src/components/EmailComposer.tsx: shared central template library replaces embedded editor; department input for property workflows; canonical owner merge selection and phone label containment.
- src/lib/email-composer.functions.ts: central department reads and matching-department write authorization; existing email sending unchanged.
- src/lib/onboarding-task-kinds.functions.ts: plan template picker reads only Onboarding contexts.
- src/lib/direct-bookings.functions.ts: existing named-template lookup additionally scopes to Direct Bookings contexts.
- src/routes/_authenticated/onboarding.templates.tsx: Email Templates tab added; workflow plan editor retained.
- src/routes/_authenticated/playbooks.tsx: Operations Email Templates tab added; existing playbook editor retained.
- src/components/onboarding/home-page/OnboardingHomeHeader.tsx, src/components/onboarding/owner-tab/WeeklyUpdateDialog.tsx, src/components/onboarding/owner-tab/OwnerTab.tsx: property-context email composers explicitly select Onboarding library, without changing sending behavior.
- src/lib/AGENTS.md: canonical contact and central department library architecture rule.
- roadmap.md: request and outstanding approval recorded.

New source: email-homeowner.server.ts; email-template-library.ts, .server.ts, .functions.ts; EmailTemplateLibrary.tsx; two focused test files. Database functions changed live: none. Staged new function: public.email_template_department_access.
