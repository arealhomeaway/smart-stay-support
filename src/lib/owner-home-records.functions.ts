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

/** Caller-scoped, enrollment-checked owner read. The database repeats the same boundary. */
export const ownerHomeWorkOrders = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: Input) => inputSchema.parse(data))
  .handler(async ({ context, data }): Promise<OwnerWorkRead> => {
    const { readOwnerRecords } = await import("@/lib/owner-home-records.server");
    return readOwnerRecords<OwnerWorkRead>(context.supabase, "owner_home_work_orders", { _program_id: data.programId, _property_ids: data.propertyIds, _preview: data.preview }, "Work records could not load.");
  });

/** Real stays and separately projected clean/review facts; no guest or staff-private fields. */
export const ownerStayRecords = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: Input) => inputSchema.parse(data))
  .handler(async ({ context, data }): Promise<OwnerStayRecord[]> => {
    const { readOwnerRecords } = await import("@/lib/owner-home-records.server");
    return readOwnerRecords<OwnerStayRecord[]>(context.supabase, "owner_stay_records", { _program_id: data.programId, _property_ids: data.propertyIds, _preview: data.preview }, "Stay records could not load.");
  });
