# Operations rebuild: checked scope and decisions

## Checked

- Read all 26 pages of the uploaded **Resolve Operations Page Spec**, both existing spec files, the decision register and the system map.
- Rendered the uploaded HTML mockup in a browser. Its sample records, mockup chip and separate guide button are not production content; the PDF explicitly replaces those parts.
- Opened signed-in preview Home and Team B Queue using the requester's account. Reproduced **102 All team versus 455 Team B**. This was an Admin view, not a Property Coordinator session. The published app was not checked.
- Read live ticket ownership totals, the live `auto_assign_ticket` definition, arrival-check completion function and current maintenance-review totals.
- Checked the current Home, shell, Queue, Team B review reader, team/scope rules and ownership helper.

## What explains the confusing counts

The All team total counts tickets and standalone internal work orders. Team B instead adds five subject populations, including separate routine/departure reviews. These totals do not represent the same population. The Team B page also renders reviews in a separate four-column table before the ticket table rather than the single table in the uploaded spec.

The review reader does not select property lifecycle status or exclude old-backlog rows, although the ticket reader does exclude onboarding homes and held work. This allows the two paths to disagree about which work is live. There are 399 open maintenance-review rows in the live database; two were created before November 16. This is not a recommendation to close or remove any records.

The Admin's Only mine total of zero is not evidence that a coordinator's ownership is broken. The shared ownership helper reads current action owner, then assignee, then record/accountable owner. A coordinator session and that person's real tickets still need comparison.

## Decisions that must be reconciled before changing protected behavior

| Existing rule | Uploaded spec | Decision needed |
| --- | --- | --- |
| **T6**: ownership transfers only after Accept | Shift handoff transfers immediately, no Accept | Replace T6 for this shift-handoff flow, without changing department/home handoffs? |
| **T15 / T18**: new tickets use schedule assignment | Team B stays unclaimed; manually created Team B tickets belong to their creator | Replace Team B assignment only; preserve Team A and existing owners? |
| **C4**: no Operations action creates a Breezeway task | Send creates a real Breezeway work order using vendor and template | Approve the new sending workflow for implementation while retaining existing outbound safety gates and separate verification-send approval? |
| **C6 / T14**: cleaning uses Departure Review; inspection creates no review | Queue includes cleaning, inspection and lawn reviews | Replace the specified review rules, reusing existing records wherever possible? |
| **BN10 / arrival-check spec**: existing completion/outcome checklist | Four saved steps, clean approval, lock, maintenance and check-in details | Replace the checklist only; preserve existing creation timing, deadline and scorecard facts as the PDF instructs? |

The standing working rule requires stopping a conflicting part until these decisions are settled. No protected behavior has been changed.

## Home needs one separate choice

The request says the large photo and stale My work list make Home unusable. The uploaded PDF's **Pages not in the mockup** explicitly says Home stays as built. The mockup does not include a replacement Home.

Recommended scope: retain My work / Take one / Hand off and their canonical actions, replace the large photo with a compact greeting, and fix live-work/context consistency without closing or reassigning stale records automatically. This needs a choice because it departs from the PDF's Home-preservation instruction.

## Safety and delivery

- No Operations page implementation has been changed yet; only this review and the roadmap were written.
- No ticket, ownership, switch, schedule or external-service changes were made.
- No database package was applied. Nothing was published.
- Full tests and phone verification have not been run for this rebuild, because implementation has not started.

## Spec acceptance table

All items below are **Not built** for this rebuild, pending the decision reconciliation above. Existing implementations are not being counted as verified acceptance.

| # | Item | Result |
| --- | --- | --- |
| 1 | Top bar: New ticket, bell, Viewing as | Not built |
| 2 | Shift-end banner | Not built |
| 3 | Grouped left menu and badges | Not built |
| 4 | In-place page guide on every portal page and complete guide report | Not built |
| 5 | Routine Work four cards | Not built |
| 6 | Arrival list columns, same-day/progress chips and sorting | Not built |
| 7 | Four-step arrival check, reminders, guest informed and guidebook | Not built |
| 8 | Guest reviews list and two-step review | Not built |
| 9 | Linked Create ticket from review | Not built |
| 10 | Leads: New from email | Not built |
| 11 | Leads: Options sent and two-day follow-ups | Not built |
| 12 | Team B five tabs and matching counts | Not built |
| 13 | Four Team B due filters | Not built |
| 14 | Nine-column Team B table | Not built |
| 15 | Claim and attributed history | Not built |
| 16 | Team B automatic assignment disabled | Not built |
| 17 | Quick note | Not built |
| 18 | Reported-issue roll-up and per-issue resolution | Not built |
| 19 | Ticket panel header/details/locked dates | Not built |
| 20 | Ticket panel applicable actions | Not built |
| 21 | Confirmed Breezeway creation | Not built |
| 22 | Updates newest first with authors | Not built |
| 23 | Six-type New ticket form and creator ownership | Not built |
| 24 | New ticket with optional Breezeway send | Not built |
| 25 | One-tap handoffs, optional notes, Hand off all | Not built |
| 26 | Claims table and existing workflow | Not built |
| 27 | Old Oversight sections replaced | Not built |
| 28 | Overdue arrival bulk closure and accurate facts | Not built |
| 29 | Onboarding work orders diagnostic | Not built |
| 30 | All open tickets and guarded bulk tools | Not built |
| 31 | Who's on and existing time-off writes | Not built |
| 32 | Guest-ready standards | Not built |
| 33 | All specified action messages | Not built |
| 34 | Mockup appearance and phone sizing | Not built |
| 35 | Unnamed pages preserved and Team A reachable | Not built |
| 36 | Regression and desktop/phone acceptance | Not built |