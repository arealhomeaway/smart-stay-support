import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Loose = {
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

/** The saved Exhibit D option for a home; ready: false until the staged column exists. */
export const readExhibitDFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = context.supabase as unknown as Loose;
    const r = await db.from("onboarding_projects").select("exhibit_d_option").eq("property_id", data.propertyId).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (r.error) return { ready: false as const, option: null as string | null };
    return { ready: true as const, option: (r.data?.exhibit_d_option as string | null) ?? null };
  });

/** Saves the choice; Option 3 voids the home's utility setup steps in the same database transaction. */
export const setExhibitDFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid(), option: z.enum(["1", "2", "3"]) }).parse(d))
  .handler(async ({ context, data }) => {
    const db = context.supabase as unknown as Loose;
    const r = await db.rpc("set_exhibit_d_option", { _property_id: data.propertyId, _option: data.option });
    if (r.error) {
      if (r.error.code === "PGRST202" || r.error.code === "42883") throw new Error("This choice is not switched on yet.");
      throw new Error(r.error.message);
    }
    return r.data as { option: string; voided: number };
  });
