import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getOnboardingWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ propertyId: z.string().uuid().optional() }).optional().parse(d),
  )
  .handler(async ({ context, data }) => {
    const { loadOnboardingWorkspace } = await import("./onboarding.server");
    return loadOnboardingWorkspace(context.supabase, context.userId, data?.propertyId);
  });

export const saveOnboardingTaskFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        propertyId: z.string().uuid(),
        stage: z.string().min(1).max(40),
        title: z.string().trim().min(3).max(200),
        // Plan instructions copied from the template run past 2000 characters
        // on some steps; the old cap refused every save on them (Kati ticket 65).
        detail: z.string().trim().max(20000).default(""),
        assignedTo: z.string().uuid().nullable().default(null),
        /** New steps only: the role whose holder on this home does the work. */
        assignedSeat: z
          .enum([
            "onboarding_director",
            "onboarding_manager",
            "onboarding_project_manager",
            "utilities",
            "designer",
          ])
          .nullable()
          .optional(),
        dueOn: z.string().date().nullable().default(null),
        blocker: z.string().trim().max(500).default(""),
        requiresOwnerApproval: z.boolean().default(false),
        ownerApprovalStatus: z
          .enum([
            "not_required",
            "pending",
            "awaiting_owner",
            "changes_requested",
            "approved",
            "declined",
          ])
          .default("pending"),
        evidenceRequired: z.boolean().default(false),
        evidenceNote: z.string().trim().max(1000).default(""),
        status: z.enum(["open", "blocked", "complete", "carryover"]).default("open"),
        blocksHandoff: z.boolean().default(true),
        parentTaskId: z.string().uuid().nullable().optional(),
        dependsOn: z.array(z.string().uuid()).max(20).optional(),
        sortOrder: z.number().int().min(0).max(999).optional(),
        linkedTicketId: z.string().uuid().nullable().optional(),
        /** Fix 19 (Nov 12): a new follow-up Task stores the Task it came from. */
        followUpOf: z.string().uuid().nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { saveOnboardingTask } = await import("./onboarding.server");
    return saveOnboardingTask(context.supabase, context.userId, data);
  });

export const setPropertyLifecycleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        status: z.enum([
          "onboarding",
          "handoff_requested",
          "handoff_corrections",
          "active_operations",
          "paused",
          "offboarded",
        ]),
        stage: z.string().max(40).nullable().optional(),
        reason: z.string().trim().min(3).max(500),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { setPropertyLifecycle } = await import("./onboarding.server");
    return setPropertyLifecycle(context.supabase, context.userId, data);
  });

export const requestHandoffFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        notes: z.string().trim().max(2000).default(""),
        carryoverAccepted: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { requestHandoff } = await import("./onboarding.server");
    return requestHandoff(context.supabase, context.userId, data);
  });

export const reviewHandoffFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        handoffId: z.string().uuid(),
        expectedStep: z.string().min(1).max(60),
        decision: z.enum(["accepted", "returned"]),
        corrections: z.string().trim().max(2000).default(""),
        exceptionReason: z.string().trim().max(1000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { reviewHandoff } = await import("./onboarding.server");
    return reviewHandoff(context.supabase, context.userId, data);
  });

export const getAuditLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Admin pages are Admin only (register A20, M6).
    const { data: allowed, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error || !allowed) throw new Error("Audit history is for the Admin.");
    const { loadAuditLog } = await import("./audit.server");
    return { entries: await loadAuditLog() };
  });

/* Stage 2 — onboarding portal server functions. All of them are internal-only:
 * every handler re-checks onboarding-staff or supervisor access server-side. */

export const addOnboardingNoteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        taskId: z.string().uuid().nullable().default(null),
        body: z.string().trim().min(1).max(4000),
        mentions: z.array(z.string().uuid()).max(20).default([]),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { addOnboardingNote } = await import("./onboarding.server");
    return addOnboardingNote(context.supabase, context.userId, data);
  });

export const recordTaskExceptionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ taskId: z.string().uuid(), reason: z.string().trim().min(3).max(1000) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const { recordTaskException } = await import("./onboarding.server");
    return recordTaskException(context.supabase, context.userId, data);
  });

export const reopenOnboardingTaskFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ taskId: z.string().uuid(), reason: z.string().min(3) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { reopenOnboardingTask } = await import("./onboarding.server");
    return reopenOnboardingTask(context.supabase, context.userId, data);
  });

export const archiveOnboardingTaskFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ taskId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const { archiveOnboardingTask } = await import("./onboarding.server");
    return archiveOnboardingTask(context.supabase, context.userId, data);
  });

export const resolveExternalRecordFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        recordId: z.string().uuid(),
        propertyId: z.string().uuid().nullable().default(null),
        ownerrezPropertyId: z.string().trim().max(60).nullable().default(null),
        decision: z.enum(["match", "review", "archive"]),
        note: z.string().trim().max(1000).default(""),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { resolveExternalRecord } = await import("./onboarding.server");
    return resolveExternalRecord(context.supabase, context.userId, data);
  });

/* Controlled scheduling — preview first, apply only what is confirmed. */

export const saveScheduleAnchorsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        plannedClosingOn: z.string().date().nullable().default(null),
        actualClosingOn: z.string().date().nullable().default(null),
        actualAccessOn: z.string().date().nullable().default(null),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { saveScheduleAnchors } = await import("./onboarding-schedule.server");
    return saveScheduleAnchors(context.supabase, context.userId, data);
  });

/** Dashboard date row: closing, access and target handoff in one save. */
export const saveOnboardingMilestonesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        plannedClosingOn: z.string().date().nullable().default(null),
        actualClosingOn: z.string().date().nullable().default(null),
        actualAccessOn: z.string().date().nullable().default(null),
        targetHandoffOn: z.string().date().nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { saveOnboardingMilestones } = await import("./onboarding-milestones.server");
    return saveOnboardingMilestones(context.supabase, context.userId, data);
  });


export const previewScheduleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { previewScheduleRecalc } = await import("./onboarding-schedule.server");
    return previewScheduleRecalc(context.supabase, context.userId, data);
  });

export const applyScheduleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({ propertyId: z.string().uuid(), taskIds: z.array(z.string().uuid()).max(300) })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { applyScheduleRecalc } = await import("./onboarding-schedule.server");
    return applyScheduleRecalc(context.supabase, context.userId, data);
  });

export const setTaskScheduleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        anchor: z
          .enum(["planned_closing", "actual_closing", "actual_access"])
          .nullable()
          .default(null),
        offsetDays: z.number().int().min(-365).max(365).nullable().default(null),
        manualOverride: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { setTaskSchedule } = await import("./onboarding-schedule.server");
    return setTaskSchedule(context.supabase, context.userId, data);
  });

export const repaceProjectFromAccessFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { repaceProjectFromAccess } = await import("./onboarding-schedule.server");
    return repaceProjectFromAccess(context.supabase, context.userId, data);
  });

export const previewOnboardingTemplateFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        templateId: z.string().uuid().nullable().default(null),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { previewOnboardingTemplate } = await import("./onboarding-template.server");
    return previewOnboardingTemplate(context.supabase, context.userId, data);
  });

export const applyOnboardingTemplateFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        templateId: z.string().uuid().nullable().default(null),
        mode: z.enum(["new", "new_and_existing"]).default("new"),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { applyOnboardingTemplate } = await import("./onboarding-template.server");
    return applyOnboardingTemplate(context.supabase, context.userId, data);
  });

export const submitOwnerApprovalFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        version: z.string().trim().max(120).default(""),
        note: z.string().trim().max(1000).default(""),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { submitOwnerApproval } = await import("./onboarding.server");
    return submitOwnerApproval(context.supabase, context.userId, data);
  });

/** Input for "Send to the homeowner"; exported so the end-to-end test parses exactly what the button sends. */
export const sendTaskToOwnerInput = z.object({
  taskId: z.string().uuid(),
  note: z.string().trim().min(5).max(2000),
  version: z.string().trim().max(120).default(""),
  documentIds: z.array(z.string().uuid()).max(25).default([]),
  /** Optional answer-by date (YYYY-MM-DD); blank keeps today's rule (the Task's own due date). */
  respondBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  /** Homeowner-facing card title; blank or unchanged keeps the Task title. */
  title: z.string().trim().max(200).optional(),
});

export const sendTaskToOwnerFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => sendTaskToOwnerInput.parse(data))
  .handler(async ({ context, data }) => {
    const { sendTaskToOwner } = await import("./onboarding.server");
    return sendTaskToOwner(context.supabase, context.userId, data);
  });

/**
 * Mark as started (Task drawer). One caller-authenticated database action with its own
 * audit row; status, clocks and completion are unchanged. Until staged file 04 is applied
 * the drawer does not show the button, and this says plainly that it is not available yet.
 */
export const markTaskStartedFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ taskId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: { started_at: string; changed: boolean } | null; error: { code?: string; message?: string } | null }>;
    const res = await rpc("mark_onboarding_task_started", { _task_id: data.taskId });
    if (res.error) {
      const { isMissingDbObject } = await import("./ao-ui");
      if (isMissingDbObject(res.error)) throw new Error("Mark as started is not available yet.");
      throw new Error(res.error.message ?? "This Task could not be marked started.");
    }
    return { startedAt: res.data?.started_at ?? null, changed: Boolean(res.data?.changed) };
  });

export const recordOwnerTaskDecisionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        approved: z.boolean(),
        note: z.string().trim().min(3).max(1000),
        evidenceUrl: z.string().trim().max(500).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { recordOwnerTaskDecision } = await import("./onboarding.server");
    return recordOwnerTaskDecision(context.supabase, context.userId, data);
  });

export const confirmApprovalRequirementFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        requiresOwnerApproval: z.boolean(),
        reason: z.string().trim().min(3).max(500),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { confirmApprovalRequirement } = await import("./onboarding.server");
    return confirmApprovalRequirement(context.supabase, context.userId, data);
  });

/* ------------------------------------------------ Onboarding Project record */

const moduleEnum = z.enum([
  "pool",
  "hoa",
  "utilities",
  "repairs",
  "existing_appliances",
  "new_appliances",
  "smart_lock",
  "cameras",
  "furniture_warranty",
  "landscaping",
  "active_owner",
]);

export const getOnboardingProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { loadProjectsForActor } = await import("./onboarding-project.server");
    return loadProjectsForActor(context.supabase, context.userId);
  });

export const getPropertyProject = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { loadPropertyProjectForActor } = await import("./onboarding-project.server");
    return loadPropertyProjectForActor(context.supabase, context.userId, data.propertyId);
  });

export const startOnboardingProjectFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        branch: z.string().trim().max(80).nullable().default(null),
        projectManager: z.string().uuid().nullable().default(null),
        director: z.string().uuid().nullable().default(null),
        utilityManager: z.string().uuid().nullable().default(null),
        templateId: z.string().uuid().nullable().default(null),
        plannedClosingOn: z.string().date().nullable().default(null),
        possessionOn: z.string().date().nullable().default(null),
        targetHandoffOn: z.string().date().nullable().default(null),
        furnishingScope: z.enum(["full_furnishing", "owner_furnished", "no_furnishing"]),
        modules: z.array(moduleEnum).max(20).default([]),
        poolLocation: z.enum(["none", "neighborhood", "property"]).default("none"),

        notes: z.string().trim().max(2000).nullable().default(null),
        externalRefs: z.record(z.string(), z.string().trim().max(300)).default({}),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { startOnboardingProject } = await import("./onboarding-project.server");
    return startOnboardingProject(context.supabase, context.userId, data);
  });

export const updateOnboardingProjectFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        branch: z.string().trim().max(80).nullable().optional(),
        projectManager: z.string().uuid().nullable().optional(),
        director: z.string().uuid().nullable().optional(),
        utilityManager: z.string().uuid().nullable().optional(),
        plannedClosingOn: z.string().date().nullable().optional(),
        possessionOn: z.string().date().nullable().optional(),
        targetHandoffOn: z.string().date().nullable().optional(),
        /** Item 1 (Nov 12): the home inspection date (staged column onboarding_projects.inspection_on). */
        inspectionOn: z.string().date().nullable().optional(),
        furnishingScope: z
          .enum(["full_furnishing", "owner_furnished", "no_furnishing"])
          .optional(),
        modules: z.array(moduleEnum).max(20).optional(),
        poolLocation: z.enum(["none", "neighborhood", "property"]).optional(),

        notes: z.string().trim().max(2000).nullable().optional(),
        externalRefs: z.record(z.string(), z.string().trim().max(300)).optional(),
        reason: z.string().trim().max(500).nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { updateProject } = await import("./onboarding-project.server");
    return updateProject(context.supabase, context.userId, data);
  });

export const overrideOnboardingTaskDateFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        expectedUpdatedAt: z.string().datetime({ offset: true }),
        dueOn: z.string().date().nullable(),
        reason: z.string().trim().min(3).max(1000),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { overrideOnboardingTaskDate } = await import("./onboarding.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return overrideOnboardingTaskDate(context.supabase, context.userId, data, supabaseAdmin);
  });

/** Supervisors move a home between Onboarding and Active operations. */
export const switchPropertyLifecycleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        target: z.enum(["onboarding", "active_operations"]),
        reason: z.string().trim().min(3).max(500),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { switchPropertyLifecycle } = await import("./property-lifecycle.server");
    return switchPropertyLifecycle(context.supabase, context.userId, data);
  });

/** Move a home between the standard and Active Owner program mid-onboarding. */
export const setOnboardingProgramTypeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        activeOwner: z.boolean(),
        reason: z.string().trim().min(5).max(500),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { setOnboardingProgramType } = await import("./onboarding-program-type.server");
    return setOnboardingProgramType(context.supabase, context.userId, data);
  });

/**
 * Bulk edits on one home's open Tasks use one pending database action so the
 * completed-Task refusal, stage locks, writes and per-Task history all commit
 * or roll back together. Status, title and Opportunities are never touched.
 */
export const bulkUpdateHomeTasksFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        taskIds: z.array(z.string().uuid()).min(1).max(500),
        patch: z
          .object({
            dueOn: z.string().date().optional(),
            offsetUnit: z.enum(["calendar", "business"]).optional(),
            role: z.string().min(1).max(60).nullable().optional(),
            isRequired: z.boolean().optional(),
            blocksHandoff: z.boolean().optional(),
            stage: z.string().trim().min(1).max(40).optional(),
          })
          .refine((p) => Object.values(p).some((v) => v !== undefined), "Choose at least one change."),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    type BulkRpc = (name: string, args: Record<string, unknown>) => Promise<{
      data: {
        changed: number;
        skipped: { taskId: string; title: string; reason: string }[];
        auditRecorded: boolean;
        blockingBefore: number;
        blockingAfter: number;
      } | null;
      error: { message: string } | null;
    }>;
    // Bind: supabase-js rpc reads this.rest, so a detached reference crashes.
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as BulkRpc;
    const p = data.patch;
    const result = await rpc("bulk_update_onboarding_home_tasks", {
      _property_id: data.propertyId,
      _task_ids: data.taskIds,
      _set_due_on: p.dueOn !== undefined,
      _due_on: p.dueOn ?? null,
      _set_offset_unit: p.offsetUnit !== undefined,
      _offset_unit: p.offsetUnit ?? null,
      _set_role: p.role !== undefined,
      _role: p.role ?? null,
      _set_is_required: p.isRequired !== undefined,
      _is_required: p.isRequired ?? null,
      _set_blocks_handoff: p.blocksHandoff !== undefined,
      _blocks_handoff: p.blocksHandoff ?? null,
      _set_stage: p.stage !== undefined,
      _stage: p.stage ?? null,
    });
    if (result.error) {
      // Build 17 finding 1: a refusal names who can edit, never a misleading or database message.
      const { data: proj } = await context.supabase
        .from("onboarding_projects").select("id").eq("property_id", data.propertyId).neq("status", "cancelled").limit(1);
      const { bulkEditRefusal } = await import("@/lib/bulk-edit-refusal");
      throw new Error(bulkEditRefusal(result.error.message, (proj ?? []).length > 0));
    }
    if (!result.data) throw new Error("The bulk edit did not return a result. Nothing was saved.");
    return result.data;
  });
