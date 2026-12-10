# New Active Owner cards: duplicate check and rollout plan

Checked live (Dec 10): ao_library_cards (searched titles and text), onboarding_template_tasks, owner_task_templates, ao_home_plan_cards per home. Nothing changed.

## 1. Duplicate check

| Proposed card | Verdict | Evidence |
|---|---|---|
| Backup vendor list (HVAC, Electrician, Plumber, Handyman) | Partial overlap | N04 compares three quotes for one planned improvement only. P05 researches recurring services, not on-call trades. No card builds a standing backup list. |
| Local deals for those four trades | Partial overlap | Nothing asks for deals or discounts. Best folded into the backup vendor card as one field per vendor. |
| Quarterly pest control, set up and managed by owner | Partial overlap, rule conflict | P05 researches and recommends; N13 puts it on a calendar; both end with "ARHA schedules and approves". Onboarding templates hold staff steps "Schedule & Manage Pest Control" and "Schedule pest control". |
| Quarterly lawn fertilization and weed control | Partial overlap, rule conflict | Same as above; templates hold "Put home on regular lawn maintenance schedule" and "Set up lawn care" (mowing, not fertilization). |
| Quarterly HVAC maintenance | Partial overlap, rule conflict | P05 and N13 list HVAC service as research/calendar items only. No staff step schedules it. |
| Spring garden plan and mock up | New | N04 names landscaping only as an example of a three-quote improvement. No garden design or plant selection card. Staff steps "Request landscaping recommendations" and "Create work order for landscaping" are onboarding work, not owner design. |
| Guest welcome gift | New | No card, template step or older owner template mentions a welcome gift. |

P16 (referral contacts) and P18 (community partnerships) are marketing cards and do not overlap any proposal.

## 2. Proposed cards (wording draft, owner facing)

All cards: flexible lane, released to every Active Owner, open from day one (no staff dependency), owner logs time with the work date (year by work date, O12). Owner wording speaks of co-host work, never investment.

**A67 Build a backup vendor list with local deals** (one time, then yearly refresh)
- Steps: find two licensed, insured providers for each of HVAC, Electrician, Plumber, Handyman near the home; confirm they serve the area and after-hours availability; ask for any new-customer or service-plan deal; submit.
- Owner submits: per vendor name, trade, phone, email, website, license or insurance noted (yes/no), after hours (yes/no), deal offered (text), deal ends (date). Optional attachments (quotes, flyers).
- Staff use: list shows to staff on the home's Vendors context as owner suggestions; never becomes an approved vendor without the existing vendor review.

**A68 Set up quarterly pest control in your name** (repeatable quarterly, Weekly check-in pattern)
**A69 Set up quarterly lawn fertilization and weed control in your name** (repeatable quarterly)
**A70 Set up quarterly HVAC maintenance in your name** (repeatable quarterly)
- Steps: compare two providers, choose one, open the account in your name, schedule the first visit, share the schedule and provider contact with ARHA so we can plan around guests.
- Owner submits on setup: provider, account holder, start date, visit frequency, cost per visit, contract terms, door access needed (yes/no). Each later visit: visit date, notes, invoice or report photo.
- Card stays open with visit count and total time; owner ticks "I stopped this service" to close, staff can also close.

**A71 Design your spring garden** (one time per year)
- Steps: research plants that thrive in the home's region and season; choose a flower garden style; pick plants; sketch or build a mock up of arrangement (hand drawing, photo markup or app); list quantities.
- Owner submits: style, plant list (name, quantity, sun, bloom season), mock up file, area photos, budget. Landscaping crew carries it out in spring through existing work order approval.

**A72 Choose a welcome gift for guests** (one time, optional seasonal refresh)
- Steps: choose a gift that fits the home and local area, check cost per stay and restock path, confirm no allergy or alcohol issues.
- Owner submits: gift description, items and source, cost per stay, who restocks, photo.

## 3. Rollout and per home effect (preview only)

Active Owner homes found: 1464 Buckland Ct., 1399 Foxtail Ln., 3400 N Fern Avenue, 3361 E 153rd St S, 9211 Fitzgerald Dr., 8602 E. Galveston St. (plus demo homes, which get the same cards for testing only).

| Home | Cards now | After (A67 to A72) |
|---|---:|---:|
| 1464 Buckland Ct. | 64 | 70 |
| 1399 Foxtail Ln. | 61 | 67 |
| 3400 N Fern Avenue | 64 | 70 |
| 3361 E 153rd St S | 64 | 70 |
| 9211 Fitzgerald Dr. | 61 | 67 |
| 8602 E. Galveston St. | 64 | 70 |

- Future Active Owners: cards added to the library as released, so the existing automatic plan creation includes them.
- Package staged in docs/pending/ao-owner-managed-services/ with preflight, apply, undo, README, checksums, isolated practice; release notices suppressed (same flag as 0410), so no owner notice or email.
- Preview code: card photos, repeat pattern, submission fields; tests for repeat close, notice suppression and per home counts.
- Applied only on "Approved: apply ao-owner-managed-services". No publish without approval.

## Decisions needed from Emily
1. Owner-managed services conflict with current wording in P05 and N13 ("ARHA schedules and approves") and with onboarding staff steps that schedule pest control and lawn care. Should Active Owner homes skip those staff steps, and should P05/N13 be reworded? Without an answer both stay unchanged.
2. Keep backup vendor and local deals as one card (proposed) or two.
3. Spring garden: yearly repeat or one time only.

## Technical details
- New ao_library_cards rows A67 to A72, lock_rule none; A68 to A70 use the existing repeatable series (as A63 Weekly check-ins) with quarterly rule.
- Backfill ao_home_plan_cards per program property, unique (property, card), skip existing.
- No change to switches, schedules, Breezeway, email jobs or vendor eligibility (vendor_dispatch_eligible untouched).
