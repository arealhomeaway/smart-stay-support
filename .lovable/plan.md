# Breezeway review and approved homeowner details

## Scope

Plan only; no code, live changes, external writes or publishing before approval. Help #92–#94 are finished and saved, with the full suite passing (5,478 passed, 5 skipped, none failed), but remain unpublished and open for Emily's confirmation. #89 is Closed without email.

Reuse staff actions, property records and Work at your home. No duplicate engine/owner section, vendor portal, Notion work or ticket/dispatch/finance changes.

## Confirmed current state

Code and live Lovable Cloud checked December 16:
- 2,172 mirrored orders, 27 onboarding links, 0 watches; no backfill authorization. The verified webhook rejects stale/duplicate updates; the client targets 24 of 30 requests per minute.
- BreezewayWorkOrderPanel and guarded close/reopen/approve/acknowledge exist. Fix 2's Looks good already approves its order.
- Uploads support include_in_task_report, default off; the mirror lacks it. Verify owner eligibility.
- /owner/work renders Work at your home through owner_home_work_orders, currently maintenance only, with primary/co-owner membership guards.
- Onboarding readers use existing links/watch and reopen reasons. Reconcile done-on-create/reconciliation with approval-only completion.
- Owners lack broad staff order/photo reads. Extend the narrow owner reader, never staff-row access.

## Emily's decisions

1. Approval-only completion applies to new links only. Existing completed Tasks stay as they are; no reopening and no backfill.
2. Keep A1/A8 department access on one shared review page: Onboarding staff see and review only Onboarding work; Operations staff see and review only Operations work; Directors and Admins see both. No all-staff cross-department queue, and no change to other pages or action permissions.
3. Owner checklist answers and photos appear only after staff approval. Do not offer Live access to unapproved details; this differs from the prompt's optional Live setting.

Reviewer proposals remain open for approval within this plan: extend Work at your home, reuse Fix 2/panel and links/watch, and test writes on approved marked test homes only.

## Build order

### 1. Confirm and capture answers

Before building later features, confirm the exact Retrieve task requirements endpoint and contract from developer.breezeway.io. Fetch one explicitly identified completed task read-only and show Emily the returned structure and permission result, with secrets, codes, guest data and unrelated personal details removed. Do not write its answers to live property records. Stop if the key cannot read requirements; never guess endpoints or fields.

Extend the verified completion path with a durable fetch per task and verified update version. Noncompletion updates never fetch answers. Later completed versions create immutable captures; equal/older events cannot replace them. Missing timestamps require verified identity/fingerprint or an unresolved state, not blind duplicate fetching.

Capture order/task IDs, requirement ID, exact question text, answer/type, linked photos and capture time. Distinguish absent and empty answers. Show failures with safe retries. Refresh answers uses the same queue and limiter.

Share request/auth limits across workers, reads and retries. Respect 429 backoff. No unapproved recurring schedule.

### 2. Admin mappings

Add a mapping view under Admin tools: template, requirement/question ID and text, destination property group/field, Owner visible default off.

Use the existing field catalog and write authorization, not arbitrary browser-supplied JSON paths. Validate answer types; exclude lifecycle, identity/access authority, finance and other protected fields. Preserve H10 logged-Show protections for access codes.

Changed question text or absent mappings show Unmapped. Never guess or silently discard. Version mappings; preview old/new property values. Competing answers for one field, changed fields or stale captures require a fresh review rather than silent overwrite.

### 3. One staff review page

Provide one shared page through permitted Operations/Onboarding shell navigation with context-preserving Back. Default: completed, not reviewed, newest first. Filters: Onboarding/Operations, department, property, vendor, attention and review status. Onboarding means an existing onboarding link or the property's onboarding lifecycle. Breezeway never changes that lifecycle.

Enforce scope in the server reader and every action, not only filters: Onboarding staff receive and can review only Onboarding rows; Operations staff only Operations rows; Directors and Admins both. Counts, pagination, search and direct links use the same scope. The Onboarding/Operations filter appears only where the viewer may see both; it never widens access.

Reuse the existing panel for property/task/vendor/completion date, comments, photos and Breezeway link. Add captured answers, proposed property writes and Unmapped items. Paginate; do not fetch all orders/photos/comments before rendering.

Admin may assign reviewers only within their permitted department/context. Read access never grants write authority. Preserve outbound switches and home allowlists.

Approve reserves the exact order/capture/mapping/property version, reuses guarded Breezeway approval (including close-first where necessary), verifies the external result, then atomically records mapped field changes, old/new history, reviewer/time, owner-safe publication and eligible linked Task completion. Invalid/unmapped answers are skipped visibly.

Send back requires a comment and reuses existing reopen/comment actions under the same write guards. Verify the precise comment contract: existing reopen alone does not carry a review comment. Reopen the linked Task canonically with the recorded reason.

Mark read reuses acknowledge; it never approves or publishes details.

A lost response or partial external success becomes visibly pending. Re-read Breezeway before retry; never blindly repeat an uncertain external write. If external approval succeeds but local saving fails, resume unfinished local work from a durable receipt. No batch approval/send-back.

Fix 2, the panel and queue share one reviewed-publication finalization.

### 4. Complete linked onboarding Tasks

Reuse links/watch/status readers; verify home/Task identity and preserve reasons/history.

Only confirmed staff approval completes eligible Tasks linked after this change. Existing links and completed Tasks are untouched. Use canonical completion/reopen functions and preserve dependency, Business Decision, handoff, archived-project and role guards. Show blocked Tasks and their reasons.

Update done-on-create, reconciliation and watch together to prevent premature completion. Send-back reopens with a reason; retries cannot duplicate history or notices. No unrelated changes or backfill.

### 5. Extend Work at your home

Extend /owner/work and its reader for maintenance, inspection and cleaning; deduplicate linked orders.

Before approval return only safe task name/type, scheduled date, status and completed date. After approval return only mapped Owner visible answers and explicitly chosen, report-eligible owner photos. New captures/reopens never expose unapproved updates; retain the last approved publication where appropriate.

Never return comments, costs, vendor identity/contact details, guest/reservation data, unmapped/unapproved answers, send-back reasons or review history, including network responses. Sanitize task names, answer values, captions and photo/report metadata where they contain forbidden information. Withhold report links unless the actual report is confirmed owner-safe; approval cannot sanitize an external report.

Enforce home/membership bounds in server handlers and database policies. Preserve active co-owner access and immediate removal. Other-home owners, anonymous callers and vendors cannot read it. Use a narrow owner publication projection, never broad SELECT on staff tables. Owners cannot approve/reopen/comment/upload.

## Technical changes and staging

Additive storage: versioned captures, mappings, reviewer permissions, fetch/review receipts, history, owner publications and photo eligibility. Extend existing links/watch. Confirm schema names/keys before implementation.

Use caller-authenticated local transactions and guarded external actions. No missing-RPC direct-update fallback; preserve ACLs.

Stage every database change in a named docs/pending package with README, preflight, apply, exact undo, checksums, captured live definitions and isolated practice. Report before/after counts and permissions. Apply only after Emily's exact Approved: apply <folder> authorization. Plan approval does not authorize SQL application, publishing, sending switches or real property-field writes.

No historical capture or bulk writes/publication/recalculation. Old completed orders may be listed read-only.

## Verification

- Test completion-only fetch, stale/duplicate events, retries/rate limits, mapping drift/types, competing writes, concurrency and uncertain external/local outcomes.
- Regress Fix 2, ticket rules, dispatch, finance, onboarding holds/watch and owner readers.
- Test primary/co-owner, removed co-owner, other-home owner, anonymous and vendor privacy; forbidden data must be absent from responses and media.
- Check desktop/phone filters, pagination, mappings, permissions and owner timing.
- Complete/approve/send-back only on an explicitly approved marked test home/task; property writes need separate approval. Production excludes test homes through an isolated fixture/path, not a weakened filter. Stop if no eligible test task exists; never substitute a real home.
- Run full suite, typecheck and build before/after without weakening tests. End with the five-element status table and modified-file list. Publish only with explicit approval and safety checks.

## Remaining verification points

Verify endpoint/key permissions, photo/template identity, reviewer roles, applied completion functions, report privacy and the approved test task. No invented defaults or links.
