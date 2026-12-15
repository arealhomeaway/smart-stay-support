/** Ops Fix 2: the Admin tools list of recurring work order names hidden from arrival check step 3. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ARRIVAL_HIDDEN_NAMES_KEY, parseArrivalHiddenNames } from "./arrival-check";

type Rpc = { rpc: (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };

/** Same people who edit Automations: Admin and the Directors. The Supervisor reads only. */
async function canEdit(db: Rpc, userId: string) {
  const checks = await Promise.all([
    db.rpc("has_role", { _user_id: userId, _role: "admin" }),
    db.rpc("is_director", { _user_id: userId }),
    db.rpc("is_onboarding_director", { _user_id: userId }),
  ]);
  if (checks.some((r) => r.error)) throw new Error("Your access could not be checked.");
  return checks.some((r) => r.data === true);
}

export const saveArrivalHiddenNames = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ names: z.array(z.string().trim().min(1).max(80)).max(50) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await canEdit(context.supabase as unknown as Rpc, context.userId))) {
      return { ok: false as const, message: "Only Admin and the Directors can change this list." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { writeAudit } = await import("./audit.server");
    const value = { names: parseArrivalHiddenNames({ names: data.names }) };
    const { data: prev } = await supabaseAdmin.from("app_settings").select("value").eq("key", ARRIVAL_HIDDEN_NAMES_KEY).maybeSingle();
    const { error } = await supabaseAdmin.from("app_settings")
      .upsert({ key: ARRIVAL_HIDDEN_NAMES_KEY, value: value as never, updated_by: context.userId, updated_at: new Date().toISOString() } as never, { onConflict: "key" });
    if (error) return { ok: false as const, message: "Not saved. Try again." };
    await writeAudit({ actorId: context.userId, action: "settings.updated", entityType: "app_settings", entityId: null, entityLabel: ARRIVAL_HIDDEN_NAMES_KEY, before: prev?.value ?? null, after: value });
    return { ok: true as const, names: value.names };
  });
