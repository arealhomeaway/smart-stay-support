# Staged change: `ao-multi-home-enrollment`

Status: **APPLIED live Dec 29, 2026, 21:23:29 UTC** as `drizzle/migrations/0430_ao_multi_home_enrollment.sql` after Emily's exact approval. Audit row `2e049125-f042-4b61-8265-b0c1eecfecea`. Do not run again.
Approval phrase to apply: `Approved: apply ao-multi-home-enrollment`

## Purpose
1. Update `public.guard_owner_enrollment_activation()` so:
   - Directors (`private.is_active_owner_authority(auth.uid())`: Admin, Director of Onboarding, Director of Operations) and the automatic enrollment path (`private.auto_enrollment_scope(NEW.property_id, NEW.program_id, ARRAY['enrollment'])`: Add property, Owner Type saves, Start onboarding, 5 minute check) can add a homeowner's next home to their existing Active Owner program without needing an Admin.
   - A home can join an existing Active Owner program without a confirmed closing date (`closing_confirmed = true` / `closing_date IS NOT NULL` check removed).
   - All other rules stay identical: one program per owner, same canonical owner and demo mode required, active owner required, unauthorized staff outside automatic enrollment still blocked, nothing removed or archived, and hours from the same closing year add up together.
2. Enroll the two stuck **Runk 159th OK LLC** homes into existing program `f33946eb-ccdb-4466-b045-59994f48c1d6` (which already includes `13800 N. Avery Ln. (7D Max)`):
   - **7408 N 159th East Ave (7D Max)** (`c74ff185-daaa-4551-9268-2a51a56e81ae`), planned closing `2027-01-18`, `closing_confirmed = false`; close setup item `6405e30d-bf16-47a7-9c9b-085770aabffa`.
   - **6619 S. Aster Ave. (7D Max)** (`c469d274-9871-40a7-a579-529cbe8d20ac`), planned closing `2027-01-29`, `closing_confirmed = false`; close setup item `c11b09a6-718f-48f3-b38d-6997dbf967a5`.

## Zero owner notices or welcome emails
- Both homes receive `ao_home_plan_settings(automated = false)` (matching `13800 N. Avery Ln.`), so the `ao_enrollment_changed` trigger does not turn on automatic card release or queue any `ao_plan_ready` notice.
- Neither `enroll_active_owner` nor any welcome-email path runs (the program already has its sent welcome message).
- `apply.sql` asserts that `owner_notifications` and `owner_welcome_messages` counts for program `f33946eb-ccdb-4466-b045-59994f48c1d6` are unchanged before committing.

## Files
- `captured-live.sql`: exact live definition of `public.guard_owner_enrollment_activation()` captured Dec 29, 2026.
- `preflight.sql`: read-only live checks (function hash, Runk program/home state, open setup items).
- `apply.sql`: single-transaction guard update, two Runk enrollments, setup-item closures, zero-notice assertions, and `audit_log` entry.
- `undo.sql`: restores exact captured `public.guard_owner_enrollment_activation()`, reopens the two setup items, and reverses the two enrollment rows only if no owner hours or reviews exist on them.
- `CHECKSUMS.txt`: SHA-256 checksums for all files in this folder.