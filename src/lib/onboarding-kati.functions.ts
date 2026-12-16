/**
 * Server actions for Kati's onboarding tickets (Build 15): bulk complete on a
 * home's Plan tab, and the Breezeway section on "Work order:" steps.
 * Every action runs as the signed-in teammate; the database functions
 * bulk_complete_onboarding_tasks and save_onboarding_task_breezeway re-check
 * who may act. Nothing here writes to Breezeway unless the onboarding send
 * switch is on, and then only through the existing outbound path.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Rpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
type Loose = {
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

export type BulkCompleteResult = {
  ready: { taskId: string; title: string }[];
  held: { taskId: string; title: string; reason: string }[];
  completed: number;
  completedAt?: string;
  doneBeforeResolve?: string | null;
  /** Plan catch-up (staged Nov 12): the Undo receipt, owner cards no longer sent, approvals recorded outside Resolve. */
  batchId?: string | null;
  covered?: { taskId: string; title: string; code: string; onPlan: boolean }[];
  approvedOutside?: { taskId: string; title: string }[];
  /** Nov 18: ready Tasks that have a Breezeway work order; marking them done never changes Breezeway. */
  breezeway?: { taskId: string; title: string }[];
};

export const bulkCompleteHomeTasksFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        taskIds: z.array(z.string().uuid()).min(1).max(200),
        note: z.string().trim().max(1000).default(""),
        doneOn: z.string().date().nullable().default(null),
        fileTaskId: z.string().uuid().nullable().default(null),
        dryRun: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { data: out, error } = await (context.supabase.rpc as unknown as Rpc)("bulk_complete_onboarding_tasks", {
      _property_id: data.propertyId,
      _task_ids: data.taskIds,
      _note: data.note,
      _done_on: data.doneOn,
      _file_task_id: data.fileTaskId,
      _dry_run: data.dryRun,
    });
    if (error) throw new Error(error.message);
    return out as BulkCompleteResult;
  });

export type OnboardingBreezewayState = {
  taskTitle: string;
  link: {
    tentative_date: string | null;
    assignee_choice: "unassigned" | "person" | null;
    breezeway_person_id: number | null;
    assignee_name: string | null;
    breezeway_task_id: number | null;
    breezeway_url: string | null;
    updated_at: string;
    requires_breezeway_review?: boolean;
    review_reopen_reason?: string | null;
  } | null;
  sentTaskId: number | null;
  mirror: {
    name: string | null;
    status: string | null;
    stage: string | null;
    scheduled_date: string | null;
    assignee_names: string;
    finished_at: string | null;
    last_synced_at: string | null;
  } | null;
  comments: { author: string | null; body: string | null; commented_at: string | null }[];
  photos: { url: string | null; caption: string | null }[];
  people: { id: number; name: string }[];
  history: number;
  sendSwitchOn: boolean;
  /** Help #33: the Breezeway template set on the plan step this Task came from, if any. */
  stepTemplateId: number | null;
  home: { eligible: boolean; reason: string | null } | null;
  /** Why the Task reopened from its Breezeway work order, if it did. */
  reopenReason: string | null;
  /** Set when the box text could not be written as the work order's instructions. */
  instructionsError: string | null;
  /** A sent work order's instructions as Breezeway has them (read live; the synced copy if Breezeway does not answer). */
  instructions: { text: string | null; asOf: string | null } | null;
};

export const onboardingBreezewayStateFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ taskId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }): Promise<OnboardingBreezewayState> => {
    const db = context.supabase as unknown as Loose;
    const [task, link, outbound, people, flag, history] = await Promise.all([
      db.from("onboarding_tasks").select("id, title, property_id, template_task_id").eq("id", data.taskId).maybeSingle(),
      db.from("onboarding_task_breezeway_links").select("*").eq("task_id", data.taskId).maybeSingle(),
      db.from("breezeway_outbound_tasks").select("breezeway_task_id, status, created_at")
        .eq("onboarding_task_id", data.taskId).order("created_at", { ascending: false }).limit(1),
      db.from("breezeway_people").select("breezeway_person_id, first_name, last_name")
        .eq("active", true).eq("is_integration_identity", false).order("first_name").limit(500),
      db.from("feature_flags").select("enabled").eq("key", "onboarding_breezeway_send").maybeSingle(),
      db.from("onboarding_task_breezeway_events").select("id", { count: "exact", head: true }).eq("task_id", data.taskId),
    ]);
    for (const r of [task, link, outbound, people, flag]) if (r.error) throw new Error(r.error.message);
    if (!task.data) throw new Error("That task is not available.");
    const sentTaskId = (outbound.data?.[0]?.breezeway_task_id as number | null) ?? null;
    const bzId = (link.data?.breezeway_task_id as number | null) ?? sentTaskId;
    let mirror: OnboardingBreezewayState["mirror"] = null;
    let comments: OnboardingBreezewayState["comments"] = [];
    let photos: OnboardingBreezewayState["photos"] = [];
    let instructions: OnboardingBreezewayState["instructions"] = null;
    if (bzId) {
      const [wo, c, p] = await Promise.all([
        db.from("breezeway_work_orders")
          .select("name, description, status, stage, scheduled_date, assignees, finished_at, last_synced_at")
          .eq("breezeway_task_id", bzId).maybeSingle(),
        db.from("breezeway_work_order_comments").select("author, body, commented_at")
          .eq("breezeway_task_id", bzId).order("commented_at", { ascending: false }).limit(5),
        db.from("breezeway_work_order_photos").select("url, caption")
          .eq("breezeway_task_id", bzId).order("breezeway_created_at", { ascending: false }).limit(6),
      ]);
      for (const r of [wo, c, p]) if (r.error) throw new Error(r.error.message);
      mirror = wo.data
        ? {
            name: wo.data.name ?? null,
            status: wo.data.status ?? null,
            stage: wo.data.stage ?? null,
            scheduled_date: wo.data.scheduled_date ?? null,
            assignee_names: (Array.isArray(wo.data.assignees) ? wo.data.assignees : [])
              .map((a: { name?: string; first_name?: string; last_name?: string }) =>
                a?.name || [a?.first_name, a?.last_name].filter(Boolean).join(" "))
              .filter(Boolean)
              .join(", "),
            finished_at: wo.data.finished_at ?? null,
            last_synced_at: wo.data.last_synced_at ?? null,
          }
        : null;
      comments = c.data ?? [];
      photos = p.data ?? [];
      instructions = { text: (wo.data?.description ?? "").trim() || null, asOf: wo.data?.last_synced_at ?? null };
      const staff = await context.supabase.rpc("is_onboarding_staff", { _user_id: context.userId });
      if (!staff.error && staff.data) {
        const { workOrderInstructionsNow } = await import("@/lib/breezeway-template-instructions.server");
        instructions = await workOrderInstructionsNow(Number(bzId)).catch(() => instructions);
      }
    }
    const sendSwitchOn = flag.data?.enabled === true;
    let stepTemplateId: number | null = null;
    if (task.data.template_task_id) {
      const st = await db.from("onboarding_template_tasks").select("breezeway_template_id").eq("id", task.data.template_task_id).maybeSingle();
      const n = Number(String(st.data?.breezeway_template_id ?? "").trim());
      stepTemplateId = !st.error && Number.isInteger(n) && n > 0 ? n : null;
    }
    // The home check only matters once the switch is on; it is never asked otherwise.
    let home: OnboardingBreezewayState["home"] = null;
    if (sendSwitchOn) {
      const { outboundEligibility } = await import("@/lib/breezeway-outbound.server");
      const e = await outboundEligibility({ sourceType: "onboarding_task", sourceId: data.taskId });
      home = { eligible: e.eligible, reason: e.reason };
    }
    return {
      taskTitle: task.data.title,
      link: link.data ?? null,
      sentTaskId,
      mirror,
      comments,
      photos,
      people: ((people.data ?? []) as { breezeway_person_id: number; first_name: string | null; last_name: string | null }[])
        .map((p) => ({ id: Number(p.breezeway_person_id), name: [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || `Person ${p.breezeway_person_id}` })),
      history: history.count ?? 0,
      sendSwitchOn,
      stepTemplateId,
      home,
      instructions,
      ...(await workOrderExtras(db, data.taskId)),
    };
  });

/** Reopen reason and instructions result; both arrive with the staged onboarding-work-order-done change and read as empty before it. */
async function workOrderExtras(db: Loose, taskId: string) {
  const [watch, out] = await Promise.all([
    db.from("onboarding_task_work_order_watch").select("reopen_reason, state, reopened_at")
      .eq("task_id", taskId).order("created_at", { ascending: false }).limit(1),
    db.from("breezeway_outbound_tasks").select("instructions_error")
      .eq("onboarding_task_id", taskId).order("created_at", { ascending: false }).limit(1),
  ]);
  const w = watch.error ? null : (watch.data?.[0] as { reopen_reason: string | null; state: string } | undefined);
  const o = out.error ? null : (out.data?.[0] as { instructions_error: string | null } | undefined);
  return {
    reopenReason: w?.state === "reopened" ? w.reopen_reason ?? null : null,
    instructionsError: o?.instructions_error ?? null,
  };
}

export const saveOnboardingBreezewayFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        tentativeDate: z.string().date().nullable().default(null),
        assigneeChoice: z.enum(["unassigned", "person"]).nullable().default(null),
        breezewayPersonId: z.number().int().positive().nullable().default(null),
        breezewayRef: z.string().trim().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { data: out, error } = await (context.supabase.rpc as unknown as Rpc)("save_onboarding_task_breezeway", {
      _task_id: data.taskId,
      _tentative_date: data.tentativeDate,
      _assignee_choice: data.assigneeChoice,
      _breezeway_person_id: data.assigneeChoice === "person" ? data.breezewayPersonId : null,
      _breezeway_ref: data.breezewayRef,
    });
    if (error) throw new Error(error.message);
    const row = (out ?? {}) as { breezeway_task_id?: number | null };
    return { ok: true as const, breezewayTaskId: row.breezeway_task_id ?? null };
  });

/** Send to Breezeway: built, behind onboarding_breezeway_send (OFF). Refuses before any write while off. */
export const sendOnboardingWorkOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        /** Help #73: the Breezeway template is optional; without one the title and instructions box are sent as written. */
        templateId: z.number().int().positive().nullable().default(null),
        priority: z.enum(["low", "normal", "high", "urgent", "watch"]).default("normal"),
        title: z.string().trim().min(3).max(200).optional(),
        description: z.string().trim().max(4000).nullable().optional(),
        /** Part 3 (3.8): a note added under the description as "Note from <name>: ...". */
        note: z.string().trim().max(1000).optional(),
        /** Part 3 (3.8): the Task's own files to go with it (photos uploaded, others linked). */
        fileIds: z.array(z.string().uuid()).max(20).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = context.supabase as unknown as Loose;
    const { sendToBreezewayRefusal, onboardingSendRequestKey, stripWorkOrderPrefix } = await import("@/lib/onboarding-breezeway");
    const { breezewayDescription, breezewayFileRoute } = await import("@/lib/home-details");
    const flag = await db.from("feature_flags").select("enabled").eq("key", "onboarding_breezeway_send").maybeSingle();
    if (flag.error) throw new Error(flag.error.message);
    const switchOn = flag.data?.enabled === true;
    if (!switchOn) {
      return { ok: false as const, message: sendToBreezewayRefusal({ switchOn, homeEligible: false, tentativeDate: null, alreadyLinked: false })! };
    }
    const staff = await context.supabase.rpc("is_onboarding_staff", { _user_id: context.userId });
    if (staff.error || !staff.data) throw new Error("Onboarding staff access is required.");
    const [task, link] = await Promise.all([
      db.from("onboarding_tasks").select("id, title, detail, property_id").eq("id", data.taskId).maybeSingle(),
      db.from("onboarding_task_breezeway_links").select("*").eq("task_id", data.taskId).maybeSingle(),
    ]);
    if (task.error) throw new Error(task.error.message);
    if (link.error) throw new Error(link.error.message);
    if (!task.data) throw new Error("That task is not available.");
    const { outboundEligibility, createOutboundTask } = await import("@/lib/breezeway-outbound.server");
    const home = await outboundEligibility({ sourceType: "onboarding_task", sourceId: data.taskId });
    const refusal = sendToBreezewayRefusal({
      switchOn,
      homeEligible: home.eligible,
      homeReason: home.reason,
      tentativeDate: link.data?.tentative_date ?? null,
      alreadyLinked: Boolean(link.data?.breezeway_task_id),
    });
    if (refusal) return { ok: false as const, message: refusal };
    if (!link.data?.assignee_choice) return { ok: false as const, message: "Choose a Breezeway person, or Leave unassigned, and save first." };
    // The instructions box exactly as sent (the template's own text unless edited), then the note
    // with the sender's name. The Task's step guidance is never sent.
    const me = await db.from("profiles").select("full_name").eq("id", context.userId).maybeSingle();
    const author = (me.data?.full_name as string | null | undefined) ?? null;
    const base = data.description ?? null;
    let description = breezewayDescription(base, data.note ?? null, author);
    // Only this Task's own stored files, read as the caller (RLS applies).
    type Doc = { id: string; title: string | null; original_filename: string | null; mime_type: string | null; size_bytes: number | null; storage_path: string | null };
    let files: Doc[] = [];
    if (data.fileIds?.length) {
      const r = await db.from("documents").select("id, title, original_filename, mime_type, size_bytes, storage_path")
        .eq("entity_type", "onboarding_task").eq("entity_id", data.taskId).eq("upload_status", "stored")
        .is("archived_at", null).is("deleted_at", null).in("id", data.fileIds);
      if (r.error) throw new Error(r.error.message);
      files = ((r.data ?? []) as Doc[]).filter((f) => f.storage_path);
      if (files.length !== data.fileIds.length) return { ok: false as const, message: "One of those files is no longer on this Task. Refresh and choose again." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ATTACHMENT_BUCKET } = await import("@/lib/attachments");
    const name = (f: Doc) => f.original_filename || f.title || "File";
    const toLink = files.filter((f) => breezewayFileRoute(f) === "link");
    const toUpload = files.filter((f) => breezewayFileRoute(f) === "upload");
    if (toLink.length) {
      const lines: string[] = [];
      for (const f of toLink) {
        const u = await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).createSignedUrl(f.storage_path!, 7 * 24 * 3600);
        if (u.error || !u.data?.signedUrl) return { ok: false as const, message: `The link for ${name(f)} could not be made. Nothing was sent.` };
        lines.push(`${name(f)}: ${u.data.signedUrl}`);
      }
      description = `${description ? `${description}\n\n` : ""}Files (links open for 7 days):\n${lines.join("\n")}`;
    }
    const result = await createOutboundTask(
      {
        sourceType: "onboarding_task",
        sourceId: data.taskId,
        requestKey: onboardingSendRequestKey(data.taskId),
        title: data.title ?? stripWorkOrderPrefix(String(task.data.title)).slice(0, 200),
        // The instructions box, the sender's note and any file links.
        description: description.slice(0, 4000) || null,
        department: "maintenance",
        priority: data.priority,
        scheduledDate: link.data.tentative_date,
        scheduledTime: null,
        templateId: data.templateId,
        assigneeIds: link.data.assignee_choice === "person" && link.data.breezeway_person_id ? [Number(link.data.breezeway_person_id)] : [],
        resolveEvidenceNote: null,
      },
      context.userId,
    );
    // Photos go up after the work order exists; one refused photo never undoes the send.
    const notAdded: string[] = [];
    const bzTaskId = result.ok ? (result.link as { breezewayTaskId?: number | null } | undefined)?.breezewayTaskId ?? null : null;
    if (result.ok && toUpload.length) {
      const { breezewayRequest } = await import("@/lib/breezeway.server");
      for (const f of toUpload) {
        try {
          if (!bzTaskId) throw new Error("no task");
          const blob = await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).download(f.storage_path!);
          if (blob.error || !blob.data) throw new Error("read");
          const form = new FormData();
          form.append("file", new Blob([await blob.data.arrayBuffer()], { type: f.mime_type ?? "image/jpeg" }), name(f));
          form.append("include_in_task_report", "false");
          await breezewayRequest(`/task/${bzTaskId}/photos`, { method: "POST", allowWrite: true, retry: false, form });
        } catch {
          notAdded.push(name(f));
        }
      }
    }
    // The Task is done once its work order exists in Breezeway, through the canonical Mark done
    // (DB complete_task_on_work_order_created). A hold keeps it open and says why.
    let taskDone = false;
    let notDoneReason: string | null = null;
    const outboundId = result.ok ? (result.link as { id?: string } | undefined)?.id ?? null : null;
    if (result.ok && outboundId && bzTaskId) {
      const done = await (context.supabase.rpc as unknown as Rpc)("complete_task_on_work_order_created", { _outbound_id: outboundId });
      if (done.error) {
        notDoneReason = /could not find the function|does not exist/i.test(done.error.message)
          ? null
          : done.error.message;
      } else {
        const out = (done.data ?? {}) as { completed?: number; held?: { reason?: string }[] };
        taskDone = (out.completed ?? 0) > 0;
        if (!taskDone) notDoneReason = out.held?.[0]?.reason ?? null;
      }
    }
    if (!result.ok) return result;
    return { ...result, ...(notAdded.length ? { filesNotAdded: notAdded } : {}), taskDone, notDoneReason };
  });

export const breezewayHomeLinkFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = context.supabase as unknown as Loose;
    const r = await db.from("properties")
      .select("breezeway_property_id, breezeway_mapping_state, breezeway_mapping_verified_at")
      .eq("id", data.propertyId).maybeSingle();
    if (r.error) throw new Error(r.error.message);
    return {
      breezewayPropertyId: (r.data?.breezeway_property_id as string | number | null) ?? null,
      mappingState: (r.data?.breezeway_mapping_state as string | null) ?? null,
      verifiedAt: (r.data?.breezeway_mapping_verified_at as string | null) ?? null,
    };
  });

/** B2: Breezeway's own active templates for the Work order section (onboarding staff, read only). */
export const onboardingBreezewayTemplatesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const staff = await context.supabase.rpc("is_onboarding_staff", { _user_id: context.userId });
    if (staff.error || !staff.data) throw new Error("Onboarding staff access is required.");
    const { listBreezewayTemplates } = await import("@/lib/breezeway-directory.server");
    const templates = await listBreezewayTemplates().catch(() => []);
    return { templates: templates.map((t) => ({ id: t.id, name: t.name, department: t.department ?? null })) };
  });

/** A Breezeway template's own instructions, to fill the instructions box (onboarding staff, read only). */
export const onboardingTemplateInstructionsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ templateId: z.number().int().positive() }).parse(d))
  .handler(async ({ context, data }) => {
    const staff = await context.supabase.rpc("is_onboarding_staff", { _user_id: context.userId });
    if (staff.error || !staff.data) throw new Error("Onboarding staff access is required.");
    const { templateInstructions } = await import("@/lib/breezeway-template-instructions.server");
    return templateInstructions(data.templateId);
  });
