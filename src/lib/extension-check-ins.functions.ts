import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  extensionCloseSchema,
  extensionUpdateSchema,
  type ExtensionCheckInRow,
} from "./extension-check-ins";

type ExtensionList = { rows: ExtensionCheckInRow[]; canClose: boolean };

export const loadExtensionCheckIns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("extension_check_in_list" as never);
    if (error?.code === "PGRST202") return { available: false, rows: [], canClose: false };
    if (error) throw new Error("Could not load extension check-ins.");
    const result = data as unknown as ExtensionList;
    return { available: true, rows: result.rows ?? [], canClose: result.canClose === true };
  });

export const recordExtensionCheckIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => extensionUpdateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: receipt, error } = await context.supabase.rpc("record_extension_check_in" as never, {
      _block_id: data.blockId,
      _outcome: data.outcome,
      _note: data.note,
      _extension_until: data.extensionUntil ?? null,
      _block_end_on: data.blockEndOn ?? null,
      _expected_updated_at: data.expectedUpdatedAt ?? null,
    } as never);
    if (error?.code === "PGRST202") throw new Error("Extension check-ins are not available yet. Nothing was saved.");
    if (error) throw new Error(error.message);
    return receipt as unknown as { blockId: string; status: string; updatedAt: string; eventId: string };
  });

export const closeExtensionCheckIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => extensionCloseSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: receipt, error } = await context.supabase.rpc("close_extension_check_in" as never, {
      _block_id: data.blockId,
      _note: data.note,
      _expected_updated_at: data.expectedUpdatedAt ?? null,
    } as never);
    if (error?.code === "PGRST202") throw new Error("Extension check-ins are not available yet. Nothing was saved.");
    if (error) throw new Error(error.message);
    return receipt as unknown as { blockId: string; status: string; updatedAt: string; eventId: string | null };
  });
