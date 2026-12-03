# Automations page: plan

## Goal
One Automations page under Admin Tools that lists, explains and controls every automation in Operations and Onboarding, then lets Directors and Admin build new ones (When / If / Then), then adds formula fields. Migrated automations behave exactly as today until someone chooses to change them. Nothing is published, and no live data, permission or schedule change happens without "Approved: apply <folder>".

## Who can do what
- Admin and all Directors: turn on/off, edit, create, roll back, use the master kill switch. No built-in restrictions by area.
- Per-rule permissions: each automation has its own "Who can edit" and "Who can turn on/off" setting (roles). Only Admin can change these settings. Default for every automation: Admin and all Directors. Changes to permissions are logged in the automation's history.
- Webhook and Rai steps: only Admin can add, edit or remove them, whoever can edit the rest of the automation.
- Operations Supervisor: read-only "What's running" view.
- Everyone else: no page; they only see the "Why did this happen?" line on records.

## Phase 0: check first (no changes)
1. Read the decision register, specs and system map and list any line this plan touches (for example switches Emily alone turns on, Breezeway send approval, Active Owner home switches, queue-check rules, no Complete sweep). Any conflict is reported before building.
2. Full inventory from code and the live database: every on/off switch, every scheduled job, every hard-coded rule (database triggers, server code, the five-minute email pass). For each: what starts it, what it checks, what it does, how often it ran in the last 30 days, what it created.
3. Deliver the inventory as a review table for Emily to confirm names, plain sentences and grouping.

## Phase 1: full list, health and switches
Page layout, by area, as tables:
- Operations: Arrivals and stays, Breezeway and work orders, Tickets and escalations, Routines
- Onboarding: Project plan and tasks, Active Owner, Owner emails
- Behind the scenes: syncs, nightly jobs, notifications

Each row: name, one plain sentence, On / Off / Broken, last run, what it created this week. Opening a row shows a read-only When / If / Then description, its run log and change history.

Built so new automations slot in: one automation register (one row per automation) that existing switches and jobs point to. Existing switches stay the single source of truth; the page reads and writes them through one audited path, so nothing is duplicated.
- On/off for switches that are already switches. Turning anything on that Emily must approve after a test (email intake, Breezeway bridge, arrival checks, onboarding Send to Breezeway, portal sending) keeps that requirement.
- Scheduled jobs and hard-coded rules show as read-only in Phase 1; their status comes from real run records.
- Master kill switch: pauses every automation the engine controls; hard-coded rules not yet migrated are listed as "not covered yet" so nobody is misled.
- Broken = last run failed, or no run when one was expected.

## Phase 2: builder and migration
Builder: When / If / Then
- When: record changes (tickets, tasks, homes, bookings, owner cards), relative dates ("14 days before checkout"), schedules, outside events (OwnerRez booking, Breezeway task finished, incoming email), a button on a record.
- If: And/Or groups, If/Else branches, formulas.
- Then: multi-step with waits ("until owner responds or 3 days"), create/update records, templated emails, Breezeway tasks, unlock Active Owner cards, notify people, webhook, a Rai step (summarize, classify, draft).
- Smart assignment: the home's PM, whoever is on call, round-robin in a team, reusing today's routing rules rather than copies.

Trust and limits:
- 30-day dry-run preview before turning on: what it would have created, for which records.
- "Why did this happen?" line on every record an automation touches, naming the automation and rule.
- Versioned edits, one-click rollback, run logs.
- Optional human approval step for owner-facing emails, money and deletes (deletes still become archives).
- Role permissions and protected records always apply; automations act through the same guarded functions staff use.
- Flood guards: per-run and per-hour caps, loop detection; a rule that trips them pauses and alerts the Admin.

Migration of hard-coded automations, one at a time:
1. Describe it in the engine, run both side by side in shadow mode, compare outputs over a period until identical.
2. Staged package to switch over, with undo, applied only on approval.
3. Old code stays switchable back, nothing deleted.
Order: lowest risk first (reminders, notices), then routing and SLA, then Active Owner, handoffs and Breezeway last.

## Phase 3: formula fields
Notion-style calculated columns on Onboarding homes, budgets and tickets with a formula editor, live preview and error checks; usable in automation conditions. Read-only results, never stored over real data.

## Technical details
- New tables (staged): automation register, automation versions, automation runs and run items, approvals queue; plus per-automation role permissions; all with grants, RLS by role through has_role style helpers. Webhook and Rai step edits checked as Admin-only in the database, not just the screen.
- Engine: database event queue plus one scheduled worker that reuses the existing five-minute pass where possible rather than adding many new jobs; actions call existing canonical RPCs.
- Formulas: a small safe expression language evaluated in one shared pure module (browser and server) with tests; no free SQL.
- Each phase ships with focused tests, full suite, typecheck, build, and a staged database package (preflight, practice, undo, checksums).

## Order of delivery
Phase 0 review table, then Phase 1, then Phase 2 per automation, then Phase 3. Each phase needs Emily's approval before any apply.
