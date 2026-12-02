/**
 * Optional "Holds these steps" on an owner touchpoint (Help Ticket #36).
 * Until docs/pending/owner-step-holds is applied, reads return ready: false and nothing is held.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OwnerHold } from "@/lib/owner-holds";

type Res<T> = Promise<{ data: T | null; error: { message: string } | null }>;
type Untyped = {
  from: (t: string) => {
    select: (c: string) => { eq: (c: string, v: string) => Res<unknown[]> };
    update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => Res<unknown> };
  };
  rpc: (n: string, a: Record<string, unknown>) => Res<unknown>;
};

export const readStepOwnerHolds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ templateId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sb = context.supabase as unknown as Untyped;
    const r = await sb.from("onboarding_template_tasks").select("id, holds_step_ids").eq("template_id", data.templateId);
    if (r.error) return { ready: false, byStep: {} as Record<string, string[]> };
    const byStep: Record<string, string[]> = {};
    for (const row of (r.data ?? []) as { id: string; holds_step_ids: string[] | null }[]) byStep[row.id] = row.holds_step_ids ?? [];
    return { ready: true, byStep };
  });

export const saveStepOwnerHolds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ stepId: z.string().uuid(), heldStepIds: z.array(z.string().uuid()).max(20) }).parse(d))
  .handler(async ({ context, data }) => {
    if (data.heldStepIds.includes(data.stepId)) throw new Error("A step cannot hold itself.");
    const sb = context.supabase as unknown as Untyped;
    const r = await sb.from("onboarding_template_tasks").update({ holds_step_ids: [...new Set(data.heldStepIds)] }).eq("id", data.stepId);
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

export const readHomeOwnerHolds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sb = context.supabase as unknown as Untyped;
    const r = await sb.rpc("onboarding_owner_holds", { _property_id: data.propertyId });
    if (r.error) return { ready: false, holds: [] as OwnerHold[] };
    const holds = ((r.data ?? []) as { task_id: string; touchpoint_task_id: string; touchpoint_title: string; exception_reason: string | null }[])
      .map((h) => ({ taskId: h.task_id, touchpointTaskId: h.touchpoint_task_id, touchpointTitle: h.touchpoint_title, exceptionReason: h.exception_reason }));
    return { ready: true, holds };
  });
