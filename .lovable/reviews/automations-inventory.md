# Automations: Phase 0 check (read only, Dec 3)

Checked: live switches and scheduled jobs, live database triggers, the decision register, and the app code. Nothing was changed.

## Decision register lines this touches
| Line | What it says | Effect on the plan |
|---|---|---|
| M1, M6 | Admin menu already names "Logic and Automations"; Directors get it as view | The page will be called **Logic and Automations** (not a new name). M6 says Directors view; your new rule gives all Directors edit. Needs your OK to update M6. |
| B9 | Rules move out of code into a settings store with a page | Matches the plan. No page exists in the code yet. |
| B5, BN11 | Only COO, CEO and Admin change scorecard/bonus goals, with 30 days notice | Bonus and scorecard rules would stay with COO, CEO and Admin, unless you say Directors get these too. |
| H11 | Automatic means automatic, no button | Kept: "button on a record" triggers are only for new automations you create. |
| C4, O10 | Nothing writes to Breezeway without a switch and your verification send | Kept: Breezeway actions use the same guarded send. |
| T15 | Route by the time | Smart assignment reuses this rule, not a copy. |

## On/off switches (30)
On now: arrival checks, Breezeway bridge, Breezeway outbound (pilot), six guided checklists, claims menu, email intake, onboarding Send to Breezeway, onboarding external sync (read only), onboarding home tiles, onboarding v2, SharePoint docs, operations queue v2, PID nightly copy, survey review check, vendor portal, Work Map, Work Orders page.
Off now: old Ready for arrival button, Finance packet button, imported tickets page, internal work orders, OneDrive copy, owner alerts, quarterly reviews, quarterly scheduler.
Note: several switches are screen visibility, not automations (menus, tiles, pages). Plan: list them in a separate "Screens" group, not as automations.

## Scheduled jobs (16)
| Job | Runs | State |
|---|---|---|
| Mailbox sync | every minute | On |
| Ticket timed alerts | every minute | On |
| Arrival checks | every minute | On |
| Direct Booking approval escalation | every 20 seconds | On |
| Owner alerts delivery (the five-minute pass) | every 5 minutes | On |
| Breezeway safety sweep | every 10 minutes | On |
| Bonus periods | hourly | On |
| STR cleaner time, nightly | 4 times each morning | On |
| STR cleaner weekly digest | Mondays | On |
| Nightly backups (two times) and export continue/missed checks | nightly | On |
| Handoff reminders | daily | On |
| Team records draw | Mondays | On |
| Quarterly inspection scheduler | daily | Off |
OwnerRez hourly sync and PID nightly copy were not in this list by name; Phase 1 will confirm which job runs them before showing their status.

## Hard-coded rules found as database triggers (main ones)
Tickets: auto assign, automated type, owner notice, ticket alerts, handoff carry-over, work item sync. Approvals and guest recovery: approval alerts, unrouted approval alert. Handoffs: handoff alerts. Onboarding: Active Owner card unlock on task done, Director alert when a PM adds a task, task done alert, handoff ready alert, note alerts. Active Owner enrollment: 8 rules (activation, owner, closing date sync, ticket opportunities, window). Leads: new Direct Booking alert. Surveys: response creates a review. Findings: correction created. Plus server-code rules (After-stay blocks, extension check-ins, routing, SLA clocks) to be listed in Phase 1.

## Need your answers
1. Update M6 so all Directors can edit on Logic and Automations?
2. Bonus and scorecard rules: keep with COO, CEO and Admin (B5), or open to Directors?
3. OK to show screen-visibility switches in a separate "Screens" group?
