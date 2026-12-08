import { ONBOARDING_BREEZEWAY_SEND_FLAG } from "@/lib/onboarding-breezeway";
import { formatPropertyLabel } from "@/lib/property-label";
import { MAINTENANCE_POLICY_VERSION } from "@/lib/maintenance-policy";
/**
 * Breezeway outbound task creation (server-only).
 *
 * Approved beta scope, deliberately narrow:
 *   - Resolve remains the operational source of truth. A Breezeway task is a
 *     downstream copy; Breezeway never changes Resolve state from here.
 *   - Writes are restricted to properties whose Breezeway mapping state is
 *     `verified` (see breezeway-mapping.server.ts). Any other property —
 *     unmapped, ambiguous, inactive, excluded, demo or archived — is refused
 *     server-side.
 *   - The `breezeway_outbound` feature flag must be ON. OFF means no write.
 *
 * Idempotency (double-click and retry protection):
 *   1. Every attempt carries a caller-supplied `requestKey`, unique in the
 *      database. A repeated submit of the same intent (double click, browser
 *      retry, network retry) reuses that key and returns the first row instead
 *      of creating a second Breezeway task.
 *   2. A partial unique index allows only ONE in-flight ('creating') row per
 *      Resolve record, so two different keys racing cannot both call Breezeway.
 *   3. `breezeway_task_id` is unique, so the same external task can never be
 *      recorded twice.
 *   A deliberate second task for the same record is still possible: it comes
 *      from a new request key raised by a new, explicit user action.
 */
import { BreezewayError, breezewayRequest } from "./breezeway.server";
import {
  BREEZEWAY_OUTBOUND_FLAG,
  BREEZEWAY_DEPARTMENTS,
  BREEZEWAY_PRIORITIES,
  type BreezewayOutboundEligibility,
  type BreezewayOutboundLink,
  type BreezewayOutboundReviewItem,
  type BreezewayOutboundStatus,
} from "./breezeway-outbound";

export type OutboundSource = { sourceType: "ticket" | "onboarding_task"; sourceId: string };

export type CreateOutboundInput = OutboundSource & {
  /** Exact selected Work Order for accepted-vendor dispatch. No find/create fallback. */
  workOrderId?: string;
  requestKey: string;
  title: string;
  description: string | null;
  department: string | null;
  priority: string | null;
  scheduledDate: string | null;
  scheduledTime: string | null;
  /** Breezeway checklist template chosen by the operator, if any. */
  templateId?: number | null;
  /** Breezeway person ids to assign. Only ids from Breezeway's own directory. */
  assigneeIds?: number[];
  /** Resolve vendor whose eligibility and Breezeway person mapping are rechecked on send. */
  vendorOrgId?: string | null;
  /** Free-text note recording which Resolve evidence supports this Work Order. */
  resolveEvidenceNote?: string | null;
};

type Row = {
  id: string;
  source_type: "ticket" | "onboarding_task";
  ticket_id: string | null;
  onboarding_task_id: string | null;
  work_order_id: string | null;
  breezeway_task_id: number | null;
  status: BreezewayOutboundStatus;
  title: string;
  department: string | null;
  priority: string | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
  error_message: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  last_synced_at: string | null;
  last_webhook_at: string | null;
  property_id: string | null;
  breezeway_home_id: string | null;
  template_id: string | null;
  template_name: string | null;
  assignee_ids: number[] | null;
  assignee_names: string[] | null;
  resolve_evidence_note: string | null;
};

function toLink(row: Row): BreezewayOutboundLink {
  return {
    id: row.id,
    sourceType: row.source_type,
    ticketId: row.ticket_id,
    onboardingTaskId: row.onboarding_task_id,
    workOrderId: row.work_order_id,
    breezewayTaskId: row.breezeway_task_id,
    status: row.status,
    title: row.title,
    department: row.department,
    priority: row.priority,
    scheduledDate: row.scheduled_date,
    scheduledTime: row.scheduled_time,
    errorMessage: row.error_message,
    reviewNote: row.review_note,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    lastSyncedAt: row.last_synced_at,
    lastWebhookAt: row.last_webhook_at,
    templateId: row.template_id ? Number(row.template_id) : null,
    templateName: row.template_name,
    assigneeIds: row.assignee_ids ?? [],
    assigneeNames: row.assignee_names ?? [],
    resolveEvidenceNote: row.resolve_evidence_note,
  };
}

const SELECT =
  "id, source_type, ticket_id, onboarding_task_id, work_order_id, breezeway_task_id, status, title, department, priority, scheduled_date, scheduled_time, error_message, review_note, reviewed_at, created_at, last_synced_at, last_webhook_at, property_id, breezeway_home_id, template_id, template_name, assignee_ids, assignee_names, resolve_evidence_note";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function outboundEnabled() {
  const db = await admin();
  const { data } = await db
    .from("feature_flags")
    .select("key, enabled")
    .in("key", [BREEZEWAY_OUTBOUND_FLAG, INTERNAL_WORK_ORDERS_FLAG]);
  // Unknown flag defaults to OFF. Operations ticket sends link straight to
  // Breezeway while standalone internal Resolve work orders stay switched off.
  const on = new Set(((data ?? []) as { key: string; enabled: boolean }[]).filter((f) => f.enabled).map((f) => f.key));
  return on.has(BREEZEWAY_OUTBOUND_FLAG);
}

/** Onboarding Work order sends: their own switch, unknown or missing means OFF. */
async function onboardingSendOn() {
  const db = await admin();
  const { data } = await db.from("feature_flags").select("enabled").eq("key", ONBOARDING_BREEZEWAY_SEND_FLAG).maybeSingle();
  return (data as { enabled?: boolean } | null)?.enabled === true;
}

/** Resolve work orders and Breezeway sends from Resolve: off until the vendor network is in Resolve. */
export const INTERNAL_WORK_ORDERS_FLAG = "internal_work_orders";

async function internalWorkOrdersOn() {
  const db = await admin();
  const { data } = await db.from("feature_flags").select("enabled").eq("key", INTERNAL_WORK_ORDERS_FLAG).maybeSingle();
  return Boolean((data as { enabled: boolean } | null)?.enabled);
}

/**
 * Resolves the Resolve record to its property and confirms the pilot lock.
 * Demo and archived records are never sent to Breezeway.
 */
async function resolveSource(source: OutboundSource) {
  const db = await admin();
  let propertyId: string | null = null;
  let defaults: { title: string; description: string | null; priority: string | null } | null =
    null;

  if (source.sourceType === "ticket") {
    const { data, error } = await db
      .from("tickets")
      .select("id, title, description, priority, property_id, is_demo, archived_at")
      .eq("id", source.sourceId)
      .maybeSingle();
    if (error) throw new Error("Could not read that ticket.");
    if (!data) throw new Error("That ticket does not exist.");
    const t = data as unknown as {
      title: string;
      description: string | null;
      priority: string | null;
      property_id: string | null;
      is_demo: boolean | null;
      archived_at: string | null;
    };
    if (t.is_demo) throw new Error("Demo tickets are never sent to Breezeway.");
    if (t.archived_at) throw new Error("Archived tickets are never sent to Breezeway.");
    propertyId = t.property_id;
    defaults = { title: t.title, description: t.description, priority: t.priority };
  } else {
    const { data, error } = await db
      .from("onboarding_tasks")
      .select("id, title, detail, property_id, is_demo, archived_at")
      .eq("id", source.sourceId)
      .maybeSingle();
    if (error) throw new Error("Could not read that onboarding task.");
    if (!data) throw new Error("That onboarding task does not exist.");
    const t = data as unknown as {
      title: string;
      detail: string | null;
      property_id: string | null;
      is_demo: boolean | null;
      archived_at: string | null;
    };
    if (t.is_demo) throw new Error("Demo tasks are never sent to Breezeway.");
    if (t.archived_at) throw new Error("Archived tasks are never sent to Breezeway.");
    propertyId = t.property_id;
    // A Task's step guidance is never sent to Breezeway; the instructions come only from the box.
    defaults = { title: t.title, description: null, priority: null };
  }

  if (!propertyId) throw new Error("That record has no property, so it cannot reach Breezeway.");

  const { data: prop, error: propError } = await db
    .from("properties")
    .select("id, name, breezeway_property_id, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id")
    .eq("id", propertyId)
    .maybeSingle();
  if (propError) throw new Error("Could not read the property.");
  const property = prop as unknown as {
    id: string;
    name: string | null;
    breezeway_property_id: string | null;
  } | null;

  return { propertyId, property, defaults };
}

/** What the UI may offer for one record. Never throws for the "not eligible" case. */
export async function outboundEligibility(
  source: OutboundSource,
): Promise<BreezewayOutboundEligibility> {
  const enabled = source.sourceType === "onboarding_task" ? await onboardingSendOn() : await outboundEnabled();
  try {
    const { propertyId } = await resolveSource(source);
    const { propertyWriteEligibility } = await import("./breezeway-mapping.server");
    const gate = await propertyWriteEligibility(propertyId);
    if (!gate.eligible) {
      return {
        enabled,
        eligible: false,
        reason: gate.reason,
        propertyName: gate.propertyName,
        breezewayHomeId: gate.homeId,
      };
    }
    return {
      enabled,
      eligible: enabled,
      reason: enabled ? null : source.sourceType === "onboarding_task" ? "Sending to Breezeway from onboarding is switched off." : "Breezeway outbound task creation is switched off.",
      propertyName: gate.propertyName,
      breezewayHomeId: gate.homeId,
    };
  } catch (error) {
    return {
      enabled,
      eligible: false,
      reason: error instanceof Error ? error.message : "Not eligible.",
      propertyName: null,
      breezewayHomeId: null,
    };
  }
}

export async function listOutboundLinks(source: OutboundSource): Promise<BreezewayOutboundLink[]> {
  const db = await admin();
  const column = source.sourceType === "ticket" ? "ticket_id" : "onboarding_task_id";
  const { data, error } = await db
    .from("breezeway_outbound_tasks")
    .select(SELECT)
    .eq(column, source.sourceId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not read the Breezeway link history.");
  return ((data ?? []) as unknown as Row[]).map(toLink);
}

async function rowByRequestKey(requestKey: string) {
  const db = await admin();
  const { data } = await db
    .from("breezeway_outbound_tasks")
    .select(SELECT)
    .eq("request_key", requestKey)
    .maybeSingle();
  return (data as unknown as Row | null) ?? null;
}

function clean(value: string | null, max: number) {
  const v = (value ?? "").trim();
  return v ? v.slice(0, max) : null;
}

export type CreateOutboundResult =
  | { ok: true; link: BreezewayOutboundLink; historySaved?: boolean }
  | { ok: false; message: string; link?: BreezewayOutboundLink; retryable?: boolean };

/**
 * Reports the true state of a previous attempt carrying the same request key.
 * Returning a bare `ok: true` here would tell the operator a task exists when
 * the first attempt actually failed or is unresolved.
 */
function resultForExisting(row: Row): CreateOutboundResult {
  const link = toLink(row);
  if (row.status === "created" || row.status === "synced") return { ok: true, link };
  if (row.status === "creating") {
    return { ok: false, message: "This request is already being sent to Breezeway.", link };
  }
  if (row.status === "needs_review") {
    return {
      ok: false,
      message:
        "The earlier attempt is unresolved. Resolve cannot tell whether Breezeway created it. An admin must check Breezeway before it is sent again.",
      link,
    };
  }
  // Terminal, DEFINITE outcomes. Nothing exists in Breezeway for this key, so a
  // fresh explicit send is legitimate: `retryable` tells the UI to mint a new
  // request key. The idempotency contract is unchanged — this key stays spent.
  if (row.status === "abandoned") {
    return {
      ok: false,
      message:
        "This attempt was reviewed and closed. Start a new send if the work is still needed.",
      link,
      retryable: true,
    };
  }
  return {
    ok: false,
    message: row.error_message ?? "The earlier attempt failed. Nothing was created in Breezeway.",
    link,
    retryable: true,
  };
}

/**
 * Creates ONE Breezeway task for a Resolve record. Safe to call twice with the
 * same request key: the second call returns the first result without touching
 * Breezeway.
 */
export async function createOutboundTask(
  input: CreateOutboundInput,
  actorId: string,
): Promise<CreateOutboundResult> {
  // Idempotent fast path. The earlier attempt's REAL state is reported —
  // a failed or uncertain first attempt must never look like a success.
  const existing = await rowByRequestKey(input.requestKey);
  if (existing) {
    if ((input.workOrderId && existing.work_order_id !== input.workOrderId) || existing.source_type !== input.sourceType || (input.sourceType === "ticket" ? existing.ticket_id : existing.onboarding_task_id) !== input.sourceId) return { ok: false, message: "This sending reference belongs to different work. Refresh before sending." };
    return resultForExisting(existing);
  }

  // Nov 12 (B1): an onboarding send needs only its own switch plus the checks below
  // (verified home, not demo, one send per Task). Ticket sends are unchanged.
  if (input.sourceType === "onboarding_task") {
    if (!(await onboardingSendOn())) {
      return {
        ok: false,
        message: "Sending to Breezeway from onboarding is switched off. Create the work order in Breezeway, then paste its number on the task.",
      };
    }
  } else {
    if (!(await outboundEnabled())) {
      return { ok: false, message: "Breezeway outbound task creation is switched off." };
    }
  }
  // Guard failures (missing record, demo, archived, no property) are turned
  // into a sanitized refusal — they are never surfaced as thrown errors.
  let resolved: Awaited<ReturnType<typeof resolveSource>>;
  try {
    resolved = await resolveSource(input);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "That record cannot be sent to Breezeway.",
    };
  }
  const { propertyId, defaults } = resolved;
  // Onboarding "Work order:" tasks have their own switch, off until Emily turns it
  // on after a verification send (Kati ticket 67). Checked before any write; other
  // onboarding vendor tasks keep the existing dispatch rules unchanged.
  // (The onboarding switch was checked above for every onboarding send.)
  if (!propertyId) return { ok: false, message: "This record has no home." };
  try {
    const { assertPilotHome } = await import("./pilot-dispatch.server");
    await assertPilotHome(propertyId);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not check Breezeway sending settings." };
  }
  // Single write gate: the persisted, deterministic mapping state.
  const { propertyWriteEligibility } = await import("./breezeway-mapping.server");
  const gate = await propertyWriteEligibility(propertyId);
  if (!gate.eligible || !gate.homeId) {
    return {
      ok: false,
      message: gate.reason ?? "This property is not eligible for Breezeway writes.",
    };
  }
  const allowedHomeId: string = gate.homeId;

  const title = clean(input.title, 200) ?? defaults?.title ?? "Resolve task";
  const description = clean(input.description, 4000) ?? defaults?.description ?? null;
  const department = BREEZEWAY_DEPARTMENTS.includes(
    (input.department ?? "") as (typeof BREEZEWAY_DEPARTMENTS)[number],
  )
    ? input.department
    : null;
  const priority = BREEZEWAY_PRIORITIES.includes(
    (input.priority ?? "") as (typeof BREEZEWAY_PRIORITIES)[number],
  )
    ? input.priority
    : null;

  // Template and assignees are validated against Breezeway's OWN directories.
  // An operator must never be able to send an id Breezeway will not honour —
  // a silently dropped assignment reads in Resolve as "assigned" while nobody
  // in Breezeway ever receives the work.
  const { listBreezewayTemplates, listAssignableBreezewayPeople } =
    await import("./breezeway-directory.server");
  let templateId: number | null = null;
  let templateName: string | null = null;
  if (input.templateId) {
    const template = (await listBreezewayTemplates()).find((t) => t.id === input.templateId);
    if (!template) {
      return {
        ok: false,
        message: "That Breezeway template is no longer available.",
        retryable: true,
      };
    }
    templateId = template.id;
    templateName = template.name;
  }
  const assigneeIds: number[] = [];
  const assigneeNames: string[] = [];
  if (input.assigneeIds?.length) {
    const people = await listAssignableBreezewayPeople();
    for (const id of input.assigneeIds.slice(0, 10)) {
      const person = people.find((p) => p.id === id);
      if (!person) {
        return {
          ok: false,
          message: "One of the selected people is no longer active in Breezeway.",
          retryable: true,
        };
      }
      assigneeIds.push(person.id);
      assigneeNames.push(person.name);
    }
  }
  const evidenceNote = clean(input.resolveEvidenceNote ?? null, 1000);

  const db = await admin();

  let vendorName: string | null = null;
  if (input.vendorOrgId) {
    if (input.sourceType !== "ticket") return { ok: false, message: "A Resolve vendor can only be chosen for a ticket send." };
    const [{ data: vendor, error: vendorError }, { data: eligible, error: eligibleError }] = await Promise.all([
      db.from("vendor_orgs").select("id, display_name, legal_name, breezeway_person_id").eq("id", input.vendorOrgId).maybeSingle(),
      db.rpc("vendor_dispatch_eligible", { _org: input.vendorOrgId }),
    ]);
    const personId = Number(vendor?.breezeway_person_id);
    if (vendorError || eligibleError || !vendor || eligible !== true) {
      return { ok: false, message: "That vendor is not eligible for new work. Choose another vendor.", retryable: true };
    }
    if (!Number.isSafeInteger(personId) || personId <= 0 || assigneeIds.length !== 1 || assigneeIds[0] !== personId) {
      return { ok: false, message: "The vendor's Breezeway mapping changed. Refresh and choose the vendor again.", retryable: true };
    }
    vendorName = vendor.display_name ?? vendor.legal_name ?? "the selected vendor";
  }

  if (input.workOrderId) {
    // No direct-write fallback while the staged transactional guards are pending.
    const rpc = (db.rpc as unknown as (name: string) => Promise<{ data: unknown; error: unknown }>).bind(db);
    const ready = await rpc("pilot_dispatch_ready");
    if (ready.error || ready.data !== true) return { ok: false, message: "Breezeway dispatch safeguards are not set up yet. Nothing was sent." };
    const { data: selected, error } = await db.from("work_orders").select("*").eq("id", input.workOrderId).maybeSingle();
    if (error || !selected || selected.ticket_id !== input.sourceId || selected.property_id !== propertyId || input.sourceType !== "ticket") return { ok: false, message: "The selected Work Order does not belong to this Ticket and home." };
    if (selected.closed_at || ["closed", "cancelled", "canceled"].includes(selected.phase)) return { ok: false, message: "This Work Order is closed or cancelled. Nothing was sent." };
    if (selected.dispatched_at || ["sent", "simulated", "uncertain"].includes(selected.breezeway_handoff_status)) return { ok: false, message: "This Work Order was already dispatched or is awaiting review." };
    const { authorizationState } = await import("./vendor-sourcing");
    const authorization = authorizationState({ ...selected, phase: selected.phase === "mitigation" ? "mitigation" : "permanent" });
    if (!authorization.satisfied) return { ok: false, message: authorization.label };
    const { data: accepted } = await db.from("work_order_vendor_candidates").select("vendor_org_id, vendor_orgs:vendor_org_id (breezeway_person_id)").eq("work_order_id", selected.id).eq("status", "accepted").maybeSingle();
    const vendor = (accepted as unknown as { vendor_org_id: string; vendor_orgs: { breezeway_person_id: unknown } } | null);
    try {
      const { acceptedVendorAppointment } = await import("./pilot-dispatch");
      const appointment = acceptedVendorAppointment(vendor?.vendor_orgs?.breezeway_person_id, selected.scheduled_for);
      if (vendor?.vendor_org_id !== selected.vendor_org_id || JSON.stringify(appointment.assigneeIds) !== JSON.stringify(assigneeIds) || appointment.scheduledDate !== input.scheduledDate || appointment.scheduledTime !== input.scheduledTime) return { ok: false, message: "The accepted vendor or appointment changed. Refresh the Work Order before sending." };
    } catch (error) { return { ok: false, message: error instanceof Error ? error.message : "Could not verify the appointment." }; }
  }

  // Breezeway is an outbound execution channel off the canonical Resolve
  // Work Order, not a second repair record — find or create the one open
  // Work Order for this ticket and link the outbound task to it. Only
  // ticket-sourced repairs have a Work Order to link; onboarding-task
  // repairs are unaffected.
  let workOrderId: string | null = input.workOrderId ?? null;
  if (input.sourceType === "ticket" && !input.workOrderId && (await internalWorkOrdersOn())) {
    const openWo = await db
      .from("work_orders")
      .select("id")
      .eq("ticket_id", input.sourceId)
      .is("closed_at", null)
      .maybeSingle();
    if (openWo.error) {
      return { ok: false, message: "Could not verify the ticket's open Resolve Work Order." };
    }
    if (openWo.data) {
      workOrderId = openWo.data.id;
    } else {
      const ticketRow = await db
        .from("tickets")
        .select("priority, is_demo")
        .eq("id", input.sourceId)
        .maybeSingle();
      const ticketPriority = ["p1", "p2", "p3"].includes(String(ticketRow.data?.priority))
        ? String(ticketRow.data?.priority)
        : "p3";
      const createdWo = await db
        .from("work_orders")
        .insert({
          ticket_id: input.sourceId,
          property_id: propertyId,
          title,
          scope: description,
          service_category: department,
          priority: ticketPriority,
          created_by: actorId,
          assigned_to: actorId,
          is_demo: ticketRow.data?.is_demo ?? false,
          // The database default still names policy v2; new work is decided under the current one.
          policy_version: MAINTENANCE_POLICY_VERSION,
        })
        .select("id")
        .single();
      if (!createdWo.error) {
        workOrderId = createdWo.data.id;
      } else if (createdWo.error.code === "23505") {
        // A concurrent action may have created the one open Work Order. Re-read
        // its canonical id, and refuse dispatch if that link is still uncertain.
        const racedWo = await db
          .from("work_orders")
          .select("id")
          .eq("ticket_id", input.sourceId)
          .is("closed_at", null)
          .maybeSingle();
        if (!racedWo.error) workOrderId = racedWo.data?.id ?? null;
      }
    }
    if (!workOrderId) {
      return {
        ok: false,
        message: "Could not confirm a canonical Resolve Work Order. Nothing was sent to Breezeway.",
      };
    }
  }

  const stagedDb = db as unknown as import("@supabase/supabase-js").SupabaseClient;
  const insert = await stagedDb
    .from("breezeway_outbound_tasks")
    .insert({
      ...(input.workOrderId ? { dispatch_guarded: true } : {}),
      source_type: input.sourceType,
      ticket_id: input.sourceType === "ticket" ? input.sourceId : null,
      onboarding_task_id: input.sourceType === "onboarding_task" ? input.sourceId : null,
      work_order_id: workOrderId,
      property_id: propertyId,
      breezeway_home_id: allowedHomeId,
      request_key: input.requestKey,
      status: "creating",
      title,
      description,
      department,
      priority,
      scheduled_date: input.scheduledDate,
      scheduled_time: input.scheduledTime,
      template_id: templateId === null ? null : String(templateId),
      template_name: templateName,
      assignee_ids: assigneeIds,
      assignee_names: assigneeNames,
      resolve_evidence_note: evidenceNote,
      attempts: 1,
      created_by: actorId,
    })
    .select(SELECT)
    .single();

  if (insert.error) {
    // 23505: either the same request key raced us (return that row) or another
    // creation for this record is already in flight (refuse, never duplicate).
    if (insert.error.code === "23505") {
      const raced = await rowByRequestKey(input.requestKey);
      if (raced) return resultForExisting(raced);
      return {
        ok: false,
        message:
          "Another Breezeway request for this record is still open (being created, or awaiting admin review). It must resolve first.",
      };
    }
    return { ok: false, message: input.workOrderId ? insert.error.message : "Could not record the Breezeway request." };
  }

  const row = insert.data as unknown as Row;

  try {
    const created = await breezewayRequest<{ id?: number; task?: { id?: number } }>("/task/", {
      method: "POST",
      allowWrite: true,
      // Non-idempotent: a 429/5xx may still have created the task, so a retry
      // would create a second one. Failures land in admin review instead.
      retry: false,
      body: {
        home_id: Number(allowedHomeId),
        name: title,
        ...(description ? { description } : {}),
        ...(department ? { type_department: department } : {}),
        ...(priority ? { type_priority: priority } : {}),
        ...(templateId ? { template_id: templateId } : {}),
        ...(assigneeIds.length ? { assignments: assigneeIds } : {}),
        ...(input.scheduledDate ? { scheduled_date: input.scheduledDate } : {}),
        ...(input.scheduledTime
          ? {
              scheduled_time:
                input.scheduledTime.length === 5
                  ? `${input.scheduledTime}:00`
                  : input.scheduledTime,
            }
          : {}),
      },
    });
    const taskId = created?.id ?? created?.task?.id ?? null;
    const update = await db
      .from("breezeway_outbound_tasks")
      .update({
        status: "created",
        breezeway_task_id: typeof taskId === "number" ? taskId : null,
        last_synced_at: new Date().toISOString(),
        error_message: null,
      })
      .eq("id", row.id)
      .select(SELECT)
      .single();
    if (update.error) {
      // The task exists in Breezeway; only our bookkeeping failed. Never retry
      // the write on the back of this — that is how duplicates happen.
      console.error(
        `[breezeway-outbound] created task but could not record id (${update.error.code})`,
      );
      await markNeedsReview(
        row.id,
        "Breezeway accepted the task but Resolve could not record the task id.",
      );
      const stuck = await rowById(row.id);
      return {
        ok: false,
        message:
          "The Breezeway task was created but Resolve could not record it. It is flagged for admin review. Do not send it again.",
        ...(stuck ? { link: toLink(stuck) } : {}),
      };
    }
    // Onboarding Tasks: Breezeway lets a template replace the description sent on create,
    // so what was in the instructions box is written straight after, exactly as it was.
    if (input.sourceType === "onboarding_task" && typeof taskId === "number") {
      try {
        await setOnboardingInstructions(row.id, taskId, description ?? "");
      } catch {
        console.error("[breezeway-outbound] instructions step failed after create; the work order stands.");
      }
    }
    let historySaved = true;
    if (input.sourceType === "ticket") {
      const recipient = vendorName ?? (assigneeNames.length ? assigneeNames.join(", ") : "Breezeway");
      const history = await db.from("ticket_activity").insert({
        ticket_id: input.sourceId,
        author_id: actorId,
        kind: "breezeway",
        event_type: "breezeway_work_order_sent",
        body: `Breezeway work order sent to ${recipient}.`,
      });
      if (history.error) {
        historySaved = false;
        console.error(`[breezeway-outbound] created task but ticket history was not saved (${history.error.code})`);
      }
    }
    return { ok: true, link: toLink(update.data as unknown as Row), historySaved };
  } catch (error) {
    const message = error instanceof BreezewayError ? error.message : "Breezeway did not respond.";
    // A 4xx is a definite refusal — nothing was created, so the row is closed
    // as an error and the operator may safely try again. Anything else
    // (timeout, network drop, 429/5xx) is UNCERTAIN: the task may exist in
    // Breezeway. Those are never retried automatically and never reported as
    // a plain failure — they go to the admin review queue.
    const certainRefusal =
      error instanceof BreezewayError &&
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 408 &&
      error.status !== 429;

    if (certainRefusal) {
      await db
        .from("breezeway_outbound_tasks")
        .update({ status: "error", error_message: message })
        .eq("id", row.id);
      const failed = await rowById(row.id);
      return { ok: false, message, ...(failed ? { link: toLink(failed) } : {}) };
    }

    await markNeedsReview(row.id, message);
    const uncertain = await rowById(row.id);
    return {
      ok: false,
      message: `${message} Resolve cannot tell whether the task was created, so it is flagged for admin review. Do not send it again until someone checks Breezeway.`,
      ...(uncertain ? { link: toLink(uncertain) } : {}),
    };
  }
}

/**
 * Reads the new work order and, when its instructions differ from the box text, sets them once.
 * The work order already exists, so a failure here never undoes the send; it is kept
 * on the outbound row (instructions_error) for the Task to show.
 */
async function setOnboardingInstructions(outboundId: string, breezewayTaskId: number, ours: string) {
  const db = await admin();
  const { instructionsToWrite } = await import("./onboarding-work-order-status");
  let error: string | null = null;
  try {
    const current = await breezewayRequest<{ description?: string | null }>(`/task/${breezewayTaskId}`);
    const next = instructionsToWrite(ours, current?.description ?? null);
    if (next !== null) {
      await breezewayRequest(`/task/${breezewayTaskId}`, { method: "PATCH", allowWrite: true, retry: false, body: { description: next } });
      const check = await breezewayRequest<{ description?: string | null }>(`/task/${breezewayTaskId}`);
      if (instructionsToWrite(ours, check?.description ?? null) !== null) error = "Breezeway did not keep the instructions.";
    }
  } catch (e) {
    error = e instanceof BreezewayError ? e.message : "Breezeway did not respond.";
  }
  // Columns arrive with the staged onboarding-work-order-done change; before that this write is skipped.
  const saved = await db
    .from("breezeway_outbound_tasks")
    .update({ instructions_set_at: error ? null : new Date().toISOString(), instructions_error: error } as never)
    .eq("id", outboundId);
  if (saved.error && saved.error.code !== "42703" && saved.error.code !== "PGRST204") {
    console.error(`[breezeway-outbound] instructions result not recorded (${saved.error.code})`);
  }
  return error;
}

async function rowById(id: string): Promise<Row | null> {
  const db = await admin();
  const { data } = await db
    .from("breezeway_outbound_tasks")
    .select(SELECT)
    .eq("id", id)
    .maybeSingle();
  return (data as unknown as Row | null) ?? null;
}

async function markNeedsReview(id: string, message: string) {
  const db = await admin();
  await db
    .from("breezeway_outbound_tasks")
    .update({ status: "needs_review", error_message: message })
    .eq("id", id);
}

/* ------------------------------------------------------------------ */
/* Admin recovery for uncertain records                                */
/* ------------------------------------------------------------------ */

/**
 * Every unresolved outbound record: still creating, or flagged for review.
 * This is the admin queue — nothing here is retried automatically.
 */
export async function listOutboundNeedingReview(): Promise<BreezewayOutboundReviewItem[]> {
  const db = await admin();
  const { data, error } = await db
    .from("breezeway_outbound_tasks")
    .select(SELECT)
    .in("status", ["creating", "needs_review"])
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) throw new Error("Could not read the Breezeway review queue.");
  const rows = (data ?? []) as unknown as Row[];
  if (!rows.length) return [];

  const propertyIds = [...new Set(rows.map((r) => r.property_id).filter(Boolean))] as string[];
  const names = new Map<string, string | null>();
  if (propertyIds.length) {
    const { data: props } = await db.from("properties").select("id, name, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id").in("id", propertyIds);
    for (const p of (props ?? []) as unknown as { id: string; name: string | null }[]) {
      names.set(p.id, formatPropertyLabel(p).primary);
    }
  }

  return rows.map((row) => ({
    ...toLink(row),
    propertyName: row.property_id ? (names.get(row.property_id) ?? null) : null,
    sourceTitle: row.title,
  }));
}

/**
 * Admin reconciliation of ONE uncertain record.
 *
 * `link`  — the admin found the task in Breezeway and types its id. The id is
 *           verified against Breezeway (it must exist AND belong to the pilot
 *           property) before it is accepted, so a typo cannot bind Resolve to
 *           someone else's task.
 * `abandon` — the admin confirmed no task exists. The row is closed, which
 *           also releases the in-flight lock so the work can be sent again.
 *
 * Neither branch ever calls the Breezeway create endpoint.
 */
export async function reconcileOutboundTask(
  input: { id: string; action: "link" | "abandon"; breezewayTaskId?: number | null; note: string },
  actorId: string,
): Promise<{ ok: true; link: BreezewayOutboundLink } | { ok: false; message: string }> {
  const row = await rowById(input.id);
  if (!row) return { ok: false, message: "That Breezeway record no longer exists." };
  if (row.status !== "needs_review" && row.status !== "creating") {
    return { ok: false, message: "That record is already resolved." };
  }

  const db = await admin();
  const now = new Date().toISOString();
  const note = input.note.trim().slice(0, 500) || null;

  if (input.action === "abandon") {
    const { data, error } = await db
      .from("breezeway_outbound_tasks")
      .update({
        status: "abandoned",
        reviewed_by: actorId,
        reviewed_at: now,
        review_note: note,
      })
      .eq("id", row.id)
      .select(SELECT)
      .single();
    if (error) return { ok: false, message: "Could not close that record." };
    return { ok: true, link: toLink(data as unknown as Row) };
  }

  const taskId = Number(input.breezewayTaskId);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return { ok: false, message: "Enter the Breezeway task id you found." };
  }

  // Verify before binding: read-only, and it must be the pilot property.
  let verified: { id?: number; home_id?: number } | null = null;
  try {
    verified = await breezewayRequest<{ id?: number; home_id?: number }>(`/task/${taskId}`);
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof BreezewayError
          ? `Could not confirm that task in Breezeway: ${error.message}`
          : "Could not reach Breezeway to confirm that task.",
    };
  }
  const { propertyForHomeId } = await import("./breezeway-mapping.server");
  const boundProperty =
    verified?.home_id != null ? await propertyForHomeId(verified.home_id) : null;
  if (!verified || !boundProperty) {
    return {
      ok: false,
      message: "That Breezeway task does not exist on a verified property.",
    };
  }

  const { data, error } = await db
    .from("breezeway_outbound_tasks")
    .update({
      status: "created",
      breezeway_task_id: taskId,
      error_message: null,
      last_synced_at: now,
      reviewed_by: actorId,
      reviewed_at: now,
      review_note: note,
    })
    .eq("id", row.id)
    .select(SELECT)
    .single();
  if (error) {
    // 23505 here means that Breezeway task is already recorded against
    // another Resolve record — never bind it twice.
    if (error.code === "23505") {
      return { ok: false, message: "That Breezeway task is already linked to another record." };
    }
    return { ok: false, message: "Could not record that Breezeway task id." };
  }
  return { ok: true, link: toLink(data as unknown as Row) };
}

/**
 * Reconciliation: called from the verified webhook path when Breezeway reports
 * an update for a task Resolve created. Records that Breezeway acknowledged it.
 * Never changes Resolve ticket state — Resolve stays the source of truth.
 */
export async function noteOutboundWebhook(breezewayTaskId: number) {
  const db = await admin();
  const now = new Date().toISOString();
  await db
    .from("breezeway_outbound_tasks")
    .update({ status: "synced", last_webhook_at: now, last_synced_at: now })
    .eq("breezeway_task_id", breezewayTaskId);
}
