/** Server-only Breezeway checklist-response reads. No provider writes live here. */
import { breezewayRequest } from "./breezeway.server";
import {
  parseCompletedRequirements,
  responseStructure,
  templateKeyForTask,
  type ResponseStructure,
} from "./breezeway-requirements";
import { breezewayCompleted } from "./breezeway-task-completion";
import { schemaUnavailable } from "./breezeway-review";

type MirrorRow = {
  id: string;
  property_id: string;
  breezeway_task_id: number;
  name: string | null;
  finished_at: string | null;
  properties: {
    name: string | null;
    is_demo: boolean | null;
    archived_at: string | null;
    breezeway_mapping_state: string | null;
  } | null;
};

async function completedMirror(taskId: number): Promise<MirrorRow | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("breezeway_work_orders")
    .select(
      "id, property_id, breezeway_task_id, name, finished_at, properties!inner(name, is_demo, archived_at, breezeway_mapping_state)",
    )
    .eq("breezeway_task_id", taskId)
    .maybeSingle();
  if (error) throw new Error("Could not verify the completed work order.");
  const row = data as unknown as MirrorRow | null;
  if (
    !row?.finished_at ||
    !row.properties ||
    row.properties.archived_at ||
    row.properties.breezeway_mapping_state !== "verified"
  )
    return null;
  return row;
}

export type RequirementProbeResult = {
  ok: boolean;
  taskId: number;
  workOrderName: string;
  propertyName: string;
  structure: ResponseStructure | null;
  message?: string;
};

/** Admin probe: returns response shape only, never an answer, note or media URL. */
export async function probeCompletedTaskRequirements(
  taskId: number,
): Promise<RequirementProbeResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const identity = await supabaseAdmin
    .from("breezeway_work_orders")
    .select("name, properties!inner(name)")
    .eq("breezeway_task_id", taskId)
    .maybeSingle();
  const named = identity.data as unknown as {
    name: string | null;
    properties: { name: string | null } | null;
  } | null;
  const row = await completedMirror(taskId);
  if (!row) {
    return {
      ok: false,
      taskId,
      workOrderName: named?.name ?? "Unknown work order",
      propertyName: named?.properties?.name ?? "Unknown property",
      structure: null,
      message: "Choose a completed work order from a verified, active property.",
    };
  }
  const raw = await breezewayRequest<unknown>(`/task/${taskId}/requirements`);
  return {
    ok: true,
    taskId,
    workOrderName: row.name ?? "Completed work order",
    propertyName: row.properties?.name ?? "Verified property",
    structure: responseStructure(raw),
  };
}

type CaptureTask = {
  id?: number;
  home_id?: number | null;
  template_id?: number | string | null;
  templateId?: number | string | null;
  template?: { id?: number | string | null } | null;
  updated_at?: string | null;
  modified_at?: string | null;
  type_task_status?: { stage?: string | null; code?: string | null; name?: string | null } | null;
};

async function responseFingerprint(answers: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(answers));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Durable capture after an authenticated completion read. Never writes to Breezeway. */
export async function captureCompletedTaskRequirements(
  taskId: number,
  capturedBy: string | null = null,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const available = await supabaseAdmin
    .from("breezeway_requirement_captures" as never)
    .select("id", { head: true, count: "exact" })
    .limit(0);
  if (available.error && schemaUnavailable(available.error))
    return { status: "unavailable", captureId: null };
  if (available.error) throw new Error("Checklist capture is not available.");
  const row = await completedMirror(taskId);
  if (!row?.property_id) throw new Error("That completed work order is not available.");
  const task = await breezewayRequest<CaptureTask>(`/task/${taskId}`);
  if (
    task.id !== taskId ||
    !breezewayCompleted(
      task.type_task_status?.stage ?? null,
      task.type_task_status?.name ?? task.type_task_status?.code ?? null,
    )
  ) {
    throw new Error("Breezeway no longer shows this task as completed.");
  }
  const raw = await breezewayRequest<unknown>(`/task/${taskId}/requirements`);
  const templateKey = templateKeyForTask(task, row.name ?? "Completed work order");
  const answers = parseCompletedRequirements(raw, task, templateKey);
  const fingerprint = await responseFingerprint(answers);
  const sourceUpdatedAt = task.updated_at ?? task.modified_at ?? null;
  const sourceVersion = sourceUpdatedAt
    ? new Date(sourceUpdatedAt).toISOString()
    : `fingerprint:${fingerprint}`;
  // Bound: a detached rpc loses its client and throws before any save.
  const rpc = (
    supabaseAdmin.rpc as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>
  ).bind(supabaseAdmin);
  const result = await rpc("capture_breezeway_requirements", {
    _input: {
      workOrderId: row.id,
      propertyId: row.property_id,
      taskId,
      templateKey,
      sourceUpdatedAt,
      sourceVersion,
      fingerprint,
      answers,
      capturedBy,
    },
  });
  if (result.error) throw new Error(`Checklist answers were not saved: ${result.error.message}`);
  return result.data as {
    status: string;
    captureId: string | null;
    answers?: number;
    already?: boolean;
  };
}
