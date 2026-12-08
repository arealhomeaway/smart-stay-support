import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { JobHealth } from "./automations-catalog";

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;

export const getAutomationsOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const rpc = (db.rpc as unknown as (...a: unknown[]) => unknown).bind(db) as unknown as Rpc;
    const [flags, health] = await Promise.all([
      db.from("feature_flags").select("key, label, enabled, updated_at"),
      rpc("automation_job_health"),
    ]);
    if (flags.error) throw new Error("Switches could not be loaded");
    const missing = health.error?.code === "PGRST202" || health.error?.code === "42883";
    return {
      flags: (flags.data ?? []).map((f) => ({ key: f.key, enabled: f.enabled === true, updated_at: f.updated_at })),
      jobs: health.error ? [] : ((health.data ?? []) as JobHealth[]),
      healthState: health.error ? (missing ? "pending" : "error") : "ok",
    } as { flags: { key: string; enabled: boolean; updated_at: string }[]; jobs: JobHealth[]; healthState: "ok" | "pending" | "error" };
  });

export const setAutomationSwitch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ key: z.string().min(1).max(80), enabled: z.boolean(), reason: z.string().max(500).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const rpc = (context.supabase.rpc as unknown as (...a: unknown[]) => unknown).bind(context.supabase) as unknown as Rpc;
    const { data: out, error } = await rpc("set_automation_switch", { _key: data.key, _enabled: data.enabled, _reason: data.reason ?? null });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883") return { ok: false as const, message: "Switches can be changed here once the update is approved." };
      if (error.code === "42501") return { ok: false as const, message: "You can't change this switch here." };
      return { ok: false as const, message: "The switch could not be changed. Try again." };
    }
    return { ok: true as const, enabled: out === true };
  });
