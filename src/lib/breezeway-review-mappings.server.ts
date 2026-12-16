import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  mappingCatalog,
  sameFingerprint,
  type MappingRequirement,
  type RequirementFingerprint,
  type RequirementMapping,
} from "./breezeway-review-mappings";
import { schemaUnavailable } from "./breezeway-review";

type Context = { supabase: SupabaseClient<Database>; userId: string };
type DbResult = { data: unknown; error: { message?: string; code?: string } | null };
type Loose = {
  rpc: (name: string, args: Record<string, unknown>) => Promise<DbResult>;
  from: (table: string) => {
    select: (columns: string) => { eq: (column: string, value: boolean) => Promise<DbResult> };
  };
};
type MappingRow = {
  templateKey?: unknown;
  sectionName?: unknown;
  actionText?: unknown;
  requirementType?: unknown;
  template_key?: unknown;
  section_name?: unknown;
  action_text?: unknown;
  requirement_type?: unknown;
  occurrence?: unknown;
  answerCount?: unknown;
  latestCapturedAt?: unknown;
  id?: unknown;
  lineage_id?: unknown;
  version?: unknown;
  destination_item_key?: unknown;
  owner_visible?: unknown;
};

function print(row: MappingRow): RequirementFingerprint {
  return {
    templateKey: String(row.templateKey ?? row.template_key),
    sectionName: String(row.sectionName ?? row.section_name),
    actionText: String(row.actionText ?? row.action_text),
    requirementType: String(row.requirementType ?? row.requirement_type),
    occurrence: Number(row.occurrence),
  };
}

export async function listMappings(context: Context) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const requirementsResult = await (supabaseAdmin as unknown as Loose).rpc(
      "breezeway_mapping_requirements",
      {},
    );
    if (requirementsResult.error) throw requirementsResult.error;
    const mappingsResult = await (supabaseAdmin as unknown as Loose)
      .from("breezeway_requirement_mappings")
      .select("*")
      .eq("current", true);
    if (mappingsResult.error) throw mappingsResult.error;
    const mappingRows: MappingRow[] = Array.isArray(mappingsResult.data)
      ? (mappingsResult.data as MappingRow[])
      : [];
    const requirementRows: MappingRow[] = Array.isArray(requirementsResult.data)
      ? (requirementsResult.data as MappingRow[])
      : [];
    const requirements = requirementRows.map((row) => {
      const fingerprint = print(row);
      const current = mappingRows.find((candidate) =>
        sameFingerprint(fingerprint, print(candidate)),
      );
      const mapping: RequirementMapping | null = current
        ? {
            id: String(current.id),
            lineageId: String(current.lineage_id),
            version: Number(current.version),
            fingerprint,
            destinationItemKey: String(current.destination_item_key),
            ownerVisible: current.owner_visible === true,
            current: true,
          }
        : null;
      return {
        ...fingerprint,
        answerCount: Number(row.answerCount ?? 0),
        latestCapturedAt: String(row.latestCapturedAt),
        mapping,
      };
    });
    return {
      available: true as const,
      catalog: mappingCatalog(),
      requirements: requirements as (MappingRequirement & { mapping: RequirementMapping | null })[],
    };
  } catch (error) {
    if (schemaUnavailable(error))
      return {
        available: false as const,
        catalog: mappingCatalog(),
        requirements: [],
        message: "Checklist mapping will be available after the approved update.",
      };
    throw error;
  }
}

export async function saveMapping(
  context: Context,
  input: {
    fingerprint: RequirementFingerprint;
    destinationItemKey: string;
    ownerVisible: boolean;
    expectedVersion: number;
  },
) {
  const result = await (context.supabase as unknown as Loose).rpc(
    "save_breezeway_requirement_mapping",
    { _input: input },
  );
  if (result.error) throw result.error;
  return { ok: true as const };
}
