<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- People's names show on comments, notes, conversation messages and history, for staff and homeowners; assignment and step ownership stay as roles. Why: approved Nov 12.
- Help ticket bulk transaction and grouped notification rules: see src/lib/AGENTS.md.

- Accepted-vendor Breezeway dispatch carries the exact Work Order, canonical mapped person and appointment; staged insert/close/result triggers reserve that row across the external call and block uncertain retries without replacing existing authorization functions. Admin sending scope uses one audited caller-authenticated RPC and a shared outbound gate; absent settings retain verified-home behavior, absent dispatch guards refuse sends. Why: prevent unassigned, undated, duplicate or closed-work sends with no pending-schema fallback.

- Co-owner access must use private.is_program_member (app side: isActiveProgramMember / ownerMemberProgramIds) while primary email identity stays owner_programs.owner_user_id; co-owners are added/removed only via add_program_co_owner / remove_program_co_owner, with logins from the shared findOrCreateOwnerLogin path; stage substitutions against captured live definitions with exact ACL-preserving undo and isolated tests. Why: shared authority without widening staff access or duplicating delivery.
- Property Active Owner lookup uses the home's own demo flag, reports lookup failures instead of offering enrollment, and renders the guarded homeowner roster for an existing program without a second cached identity gate. Staff activity reads exclude archived reviews and retired Opportunities. Why: enrollment and lifecycle visibility must agree across staff and homeowner screens.

- Navigation: every page must be enterable/exitable keeping property/department context; menus, breadcrumbs, Back come only from `src/lib/shell-nav.ts` + `ShellNav` (`useShellPageLabel` names a view). Why: one shell.
- Help & Feedback: rendered once in `AppShell` (`HelpFeedback.tsx`), never per page; files `help_tickets`, never Operations tickets. Why: one entry point.
- Homeowner⇄ARHA threads: append-only `owner_request_messages` via RPCs; status derived from last speaker; explicit fresh asks only via `request_owner_response` (event `response_requested`, open until an owner answer, `openResponseRequest`). Resolving/reopening an Opportunity never changes its internal Task. Why: no double-stored state; owner participation never gates internal work.
- User identity/access edits only via audited admin `updateTeammate` (src/lib/access.functions.ts). Why: one guarded path, no duplicate accounts.
- Vendor expiry reminders: DB `vendor_compliance_sweep` (deduped in `vendor_compliance_reminders`) on the 5-minute notify pass; UI state from `src/lib/vendor-compliance.ts`. Why: one rule, no new cron.
- STR cleaner safeguard rules: see `drizzle/AGENTS.md`.
- Guided Ticket = `GuidedTicketPanel` over pure `ticketGuidance`; records only guest update/path/troubleshooting/vendor; statuses, SLA, closure gates, Work Order engine unchanged. Vendor pick re-checked by DB `vendor_dispatch_eligible`. Why: one rule, no second workflow.
- Vendor Transitional Review: temporary migration flag on `vendor_orgs` (never a lifecycle status), granted only at Notion import for Active/Last Resort, fixed 60-day window enforced by DB trigger; eligibility lives only in `vendor_dispatch_eligible`. Why: one rule, no silent Approved.
- Emergency Only vendors: `vendor_orgs.emergency_only`; picker visibility in `src/lib/emergency-vendor.ts`, enforced by DB `ticket_selected_vendor_guard` (P1 free, P2 basis, P3 Supervisor override; reason/authorizer stamped). Never coverage. Why: one rule.
- Team B New ticket, guest review steps and ticket panel rules: see `src/lib/AGENTS.md`.
- Ticket opening: in-app Ticket links open `TicketWorkspace` in the shell drawer (`src/components/nav/TicketDrawer.tsx`); the full page renders the same component. Why: one Ticket implementation, page context preserved.
- Work entry: one `NewTicketForm` (page and drawer); pure `understandRecordWork` sets problem type, urgency and the stored entry_kind; One touch writes property_activity_log; repeats, Who will do it and Escalate now come only from DB functions in docs/pending/record-work. Why: one intake path, unchanged routing and clocks.
- Ordinary playbook writes use caller-authenticated transactional save/state RPCs with optimistic locks and family locks; approval retires prior active versions and updates only future work-type defaults, never existing Ticket steps. Checklist publishing stays separate. Why: draft edits cannot replace active guidance or bypass history.
- SOP upload uses the service SharePoint connection and Coach model, browser-only document reading, reserved versions and one caller-authenticated commit composing canonical draft saves; SOP review is projected from version lineage, not active status. Compensating file cleanup reads receipts before deletion and uncertain saves block retries. Why: SharePoint remains master and active guidance survives draft generation.

- Review follow-up automation start date: `app_settings` key `review_followup_automation_start` read only via `reviewImportDecision` in `src/lib/guest-feedback.ts`; unset/missing publish date = history-only. Why: one rule, replays never create retroactive follow-ups.
- Departure Review creation and clean→reservation matching rules: see `drizzle/AGENTS.md`.
- Demo flag is re-read after hydration; pages wait for `demoReady`. Why: reloads keep demo context.
- Post-handoff onboarding visibility: Operations reads completed onboarding Tasks/findings/files only via DB `read_completed_onboarding_records` + `can_read_completed_onboarding_document` (staff-only, completed Tasks, operational file categories), rendered read-only by `CompletedOnboardingRecords`. Why: one source, no Ops writes.
- Finance expense, Property Activity file and review-identity rules: see `src/lib/AGENTS.md`.
- Vendor sourcing/dispatch/execution rules: see `src/lib/AGENTS.md`.
- Active Owner hours/enablement rules: see `drizzle/AGENTS.md`.
- Active Owner enrollment uses the existing enrollActiveOwner action and one property window; durable checkpoint RPCs compose existing canonical enrollment, closing, activation and release actions, with approval-only SQL staged outside migration history until authorized. Why: retries retain successful work without a second enrollment path or accidental shared-backend changes.

- Owner notification delivery safety is enforced by the BEFORE INSERT/UPDATE block_demo_owner_notification_delivery trigger, before the AFTER INSERT network callback; demo/test alerts remain in-app only. Why: every producer shares one pre-delivery guard.
- Program activity releases use a single caller-authenticated transactional RPC for preview and execution over canonical activation, roadmap and batch-summary functions; pending SQL is not applied during code-only work. Why: counts match releases, repeats and concurrent clicks cannot duplicate summaries, and existing authority stays enforced.
- Template/home-plan bulk edit and Plan catch-up rules: see `src/lib/AGENTS.md`.
- Optional Library videos: one live row per item in `owner_library_videos` (private `resolve-attachments`, history kept); owners get server-issued short-lived links only after DB `can_view_owner_library_video`; portal reads video live by `library_template_id`. Why: one rule, replacements reach started Opportunities.
- Property setup composes existing intake, plan-start and enrollment actions through a retained receipt; retries skip successful intake. Why: one canonical setup path and visible partial failure.
- Property Active Owner groups are projections of work_items and owner_reviews; review conversation extension reuses append-only owner_request_messages without new work items. Why: both sources remain visible without duplicated canonical work or history.
- Shared homeowner-visible file selectors use MultiFileUpload and FileUploadQueue over createAttachmentUploader and the existing signed-upload actions; attachment results retain selection order and per-file retry state. Why: all sharing screens keep one upload path and independent failures.
- Shared ZIP selection uses the pinned browser-only fflate reader before FileUploadQueue; archives are never sent to attachment storage. Why: extracted files retain the same validation, visibility and upload rules.
- Opportunity creation applies priority through setOwnerAttention after canonical save, retaining the saved ID for retry; draft priority remains unavailable under the existing rule. Why: preserve authority/audit and never create duplicate Opportunities after a partial failure.
- Operations Send to owner composes the shared Opportunity editor, reviewed Ticket update and atomic Work Order owner request; one recipient helper and pending readiness guard control Phase 1 sending. Why: retain canonical writes and prevent mislabeled sends before the staged function is applied.
- Breezeway onboarding completion consumes only verified existing task refreshes, checks canonical release/scope gates, and requires an atomic integration-only RPC with history; pending SQL has no direct-update fallback. Why: no new integration, no duplicate completions, no bypass of handoff or evidence rules.
- Active Owner waiting reorder uses WaitingOrderDraft and the existing reorder_arha_opportunities action once on Save, preserving nonwaiting staff slots. Why: staff and homeowner order agree without changing released activity or Library ordering.
- Handoff uses the editable shared requirement catalog with live template-Task projections and append-only home decisions; the caller-authenticated acceptance transaction carries outstanding work into canonical Tickets with unique project/item provenance. Stable-ID duplicate-step completion remains in handoff_step_for_task. Why: one living standard, no completion gate, no duplicate Tickets or title-based rules.
- Both home pages share `HomeContextHeader` (src/components/property) and the Operations home page renders the same `TwoStepHandoff` under `?tab=handoff`; never fork handoff logic per portal. Why: one handoff implementation, no portal switching.
- Handoff acceptance visibility mirrors perform_handoff_step through authenticated seat_override_at with its database-default current time; only cover overrides extend the existing seat-holder/Admin permission. Legacy handoff RPC wrappers are retired from src. Why: one current authority rule, no alternate screen mutation path.
- After-handoff owner plan: plan items and per-home schedule are written only through caller-authenticated RPCs with add-only history; scheduling runs once inside perform_handoff_step acceptance via private.schedule_after_handoff (unique property+plan item, no backfill). Sending is a later phase. Why: one schedule source, retry-safe, nothing reaches homeowners early.
- Home display identity uses the browser-safe formatPropertyLabel and matching database helper at display/read boundaries; canonical listing names remain untouched and searchable. Why: consistent staff/homeowner labels without changing import identity or historical output.
- Project Team changes use one caller-authenticated transaction under current RLS and responsibility triggers, with eligible Task reassignment and schema-valid audit history; pending functions have no separate-write fallback. Why: a failed save cannot leave assignment and history inconsistent.
- Business-decision approval uses homeownerApprovalRequired for template writes and completion presentation, mirrored by pending database guards; existing mismatches need separate correction approval. Why: one rule without silent data repair.
- Owner follow-ups: staff are never prompted to call/text owners; the behind rule lives only in `src/lib/owner-behind.ts` and one open `owner_followup_tasks` row per home is kept by `owner-followups.server` (PM in onboarding, follow-up seat/cover after handoff). Why: one rule, no duplicate or false-alarm prompts.
- Active Owner plan engine, card de-duplication, report wording and onboarding review step rules: see `drizzle/AGENTS.md`.
- Property deletion uses one caller-authenticated, staged transaction with action-specific authority; director helpers stay unchanged. Why: atomic removal without wider access.

- Onboarding stage rules: see `src/lib/AGENTS.md`.
- Onboarding Home table and Budget & Invoices rules: see `src/lib/AGENTS.md`.
- Ticket homeowner update rules: see `src/lib/AGENTS.md`.
- Open work count: Home, Team A, Team B and Oversight use only `isOpenWork` (src/lib/operations-queue.ts); arrival tickets belong to Routine Work. Why: one count everywhere (Ops Fix 1).
- Ops Fix 1 stale-work sweeps (Direct Booking 72h alert then expiry, arrival Not recorded at check-in + 24h) run as DB functions on the existing five-minute job; Team B Old backlog is a display rule from review due time. Why: no new cron, no data moves for display.
