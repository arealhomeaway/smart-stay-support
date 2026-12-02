/**
 * Onboarding project fields from the Notion Onboarding Project Database (register O3).
 * Both writes are caller-authenticated database functions: the save runs under the
 * existing update rule for onboarding projects, the correction is Supervisor or Admin only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BUDGET_FACTS } from "@/lib/onboarding-budget-facts";
import { INVOICE_STATUSES, NOTION_STATUSES, OWNER_TYPES, PMA_STATUSES } from "@/lib/onboarding-board";

const optionalChoice = <T extends readonly [string, ...string[]]>(values: T) => z.enum(values).nullable().optional();

const patchSchema = z
  .object({
    owner_type: optionalChoice(OWNER_TYPES as unknown as [string, ...string[]]),
    project_status: optionalChoice(NOTION_STATUSES as unknown as [string, ...string[]]),
    pma_status: optionalChoice(PMA_STATUSES as unknown as [string, ...string[]]),
    invoice_status: optionalChoice(INVOICE_STATUSES as unknown as [string, ...string[]]),
    greater_area: z.string().trim().max(120).nullable().optional(),
    weekly_status: z.string().trim().max(2000).nullable().optional(),
    committed_handoff_on: z.string().date().nullable().optional(),
    ...Object.fromEntries(
      BUDGET_FACTS.map((f) => [
        f.key,
        (f.kind === "money" ? z.string().regex(/^-?\d{1,10}(\.\d{1,2})?$/) : z.string().url().max(2000).regex(/^https?:\/\//i)).nullable().optional(),
      ]),
    ),
  })
  .strict();

/** The Budget & Invoices figures; ready is false until the staged onboarding-home change is applied. */
export const readBudgetFactsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const cols = BUDGET_FACTS.map((f) => f.key).join(", ");
    const { data: row, error } = await (context.supabase as unknown as { from: (t: string) => any })
      .from("onboarding_projects")
      .select(cols)
      .eq("id", data.projectId)
      .maybeSingle();
    if (error) {
      if (/column|does not exist|schema cache/i.test(error.message)) return { ready: false as const, facts: {} as Record<string, string | null> };
      throw new Error(error.message);
    }
    const facts: Record<string, string | null> = {};
    for (const f of BUDGET_FACTS) {
      const v = (row as Record<string, unknown> | null)?.[f.key];
      facts[f.key] = v == null ? null : String(v);
    }
    return { ready: true as const, facts };
  });

export const saveOnboardingDetailsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ projectId: z.string().uuid(), patch: patchSchema }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const ownerTypeChanging = data.patch.owner_type !== undefined;
    const { readOwnerType, enrollForOwnerType } = await import("./owner-type-enrollment.server");
    const before = ownerTypeChanging ? await readOwnerType(context.supabase as never, data.projectId) : null;
    const { data: result, error } = await context.supabase.rpc("save_onboarding_project_details", {
      _project_id: data.projectId,
      _patch: data.patch,
    });
    if (error) throw new Error(error.message);
    // Owner Type set to Active Owner enrolls the home through the existing Enroll path.
    const activeOwner = ownerTypeChanging
      ? await enrollForOwnerType(context.supabase as never, context.userId, { projectId: data.projectId, before, after: data.patch.owner_type })
      : null;
    return { ...(result as { projectId: string; changed: number }), activeOwner };
  });

export const correctCommittedHandoffFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        date: z.string().date(),
        reason: z.string().trim().min(5, "Give a reason for the correction.").max(500),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { data: result, error } = await context.supabase.rpc("correct_committed_handoff_date", {
      _project_id: data.projectId,
      _date: data.date,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    return result as { projectId: string; committedHandoffOn: string };
  });
