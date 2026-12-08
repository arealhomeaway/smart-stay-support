import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OwnerStayRecord, OwnerWorkRead } from "@/lib/owner-home-records";

const inputSchema = z.object({
  programId: z.string().uuid(),
  propertyIds: z.array(z.string().uuid()).min(1).max(100),
  preview: z.boolean().default(false),
});
type Input = z.infer<typeof inputSchema>;
type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;

/** Caller-scoped, enrollment-checked owner read. The database repeats the same boundary. */
export const ownerHomeWorkOrders = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: Input) => inputSchema.parse(data))
  .handler(async ({ context, data }): Promise<OwnerWorkRead> => {
    const rpc = context.supabase.rpc as Rpc;
    const result = await rpc("owner_home_work_orders", { _program_id: data.programId, _property_ids: data.propertyIds, _preview: data.preview });
    if (result.error) throw new Error(result.error.message ?? "Work records could not load.");
    return result.data as OwnerWorkRead;
  });

/** Real stays and separately projected clean/review facts; no guest or staff-private fields. */
export const ownerStayRecords = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: Input) => inputSchema.parse(data))
  .handler(async ({ context, data }): Promise<OwnerStayRecord[]> => {
    const rpc = context.supabase.rpc as Rpc;
    const result = await rpc("owner_stay_records", { _program_id: data.programId, _property_ids: data.propertyIds, _preview: data.preview });
    if (result.error) throw new Error(result.error.message ?? "Stay records could not load.");
    return result.data as OwnerStayRecord[];
  });
