# automations-list (Logic and Automations, Phase 1)

Not applied. Apply only after Emily writes exactly `Approved: apply automations-list`.

## What changes
- Who: Admin may change every switch; all Directors change every switch except the nine sensitive ones (email intake, Breezeway bridge, both Breezeway sends, arrival checks, owner alerts, internal work orders, PID nightly copy, quarterly scheduler); the Operations Supervisor views. Nobody else.
- One reader shows each scheduled job's last run, result and the past 7 days of runs and failures. No commands or credentials are returned.
- One audited switch path: each change writes one Audit History line (before, after, who, optional reason).
- Protected switches (email intake, Breezeway bridge and sends, arrival checks, owner alerts, internal work orders, PID nightly copy, quarterly scheduler) are refused here; they stay on their own pages and existing guards.
- No table is added, no switch value changes, no schedule changes.

## Files
1. 00-preflight.sql, 2. 01-apply.sql, 3. 99-undo.sql (removes only these functions), CHECKSUMS.

## Practice
src/lib/__tests__/automations-list-sql.test.ts runs preflight, apply and undo on an isolated PGlite copy.

## Status (Dec 3, 2026)
- Applied as migration 0401 (switches only): can_edit/can_view_automations, automation_switch_protected, set_automation_switch.
- Not applied: automation_job_health. The platform blocks SQL that reads cron run history. Replacement: read each job's own run record (email_job_runs, backup_runs, cleaner_sync_runs and similar), staged separately for approval.
