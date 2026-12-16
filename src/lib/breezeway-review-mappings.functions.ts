import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "./access.server";

const fingerprint = z
  .object({
    templateKey: z.string().min(1).max(500),
    sectionName: z.string().min(1).max(1000),
    actionText: z.string().min(1).max(2000),
    requirementType: z.string().min(1).max(200),
    occurrence: z.number().int().positive(),
  })
  .strict();
const saveInput = z
  .object({
    fingerprint,
    destinationItemKey: z.string().min(1).max(100),
    ownerVisible: z.boolean().default(false),
    expectedVersion: z.number().int().nonnegative(),
  })
  .strict();

export const listRequirementMappings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    if (
      input !== undefined &&
      (typeof input !== "object" || input === null || Object.keys(input).length)
    )
      throw new Error("Unexpected mapping filters.");
    return {};
  })
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { listMappings } = await import("./breezeway-review-mappings.server");
    return listMappings(context);
  });

export const saveRequirementMapping = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveInput.parse(input))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const { saveMapping } = await import("./breezeway-review-mappings.server");
    return saveMapping(context, data);
  });
