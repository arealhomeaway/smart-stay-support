/**
 * The three dates a project manager edits from the onboarding dashboard:
 * closing, access (possession) and target handoff.
 *
 * Saving them keeps the handoff rule (access + 3 weeks standard / 4 weeks
 * Active Owner, unless typed by hand) and re-dates every task that follows an
 * anchor and has not been given a manual date.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { writeAudit } from "./audit.server";
import { assertOnboardingPropertyManagement } from "./onboarding-task-access.server";
import { resolveHandoff, type HandoffDateSource } from "./onboarding-dates";
import { autopopulateProjectDeadlines } from "./onboarding-schedule.server";

type Client = SupabaseClient<Database>;

export type MilestoneInput = {
  propertyId: string;
  plannedClosingOn: string | null;
  actualClosingOn: string | null;
  actualAccessOn: string | null;
  /** undefined = leave as is; null = back to automatic. */
  targetHandoffOn?: string | null | undefined;
};

export async function saveOnboardingMilestones(supabase: Client, userId: string, input: MilestoneInput) {
  await assertOnboardingPropertyManagement(supabase, userId, input.propertyId);

  const before = await supabase
    .from("properties")
    .select("planned_closing_on, actual_closing_on, actual_access_on")
    .eq("id", input.propertyId)
    .single();
  if (before.error) throw before.error;

  // onboarding_projects has no archived_at column; a cancelled project is the
  // retired one, and the newest live project owns the handoff date.
  const projects = await supabase
    .from("onboarding_projects")
    .select("id, modules, owner_type, target_handoff_on, target_handoff_source, planned_closing_on, possession_on")
    .eq("property_id", input.propertyId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(1);
  if (projects.error) throw projects.error;
  const project = { data: projects.data?.[0] ?? null };

  const property = await supabase
    .from("properties")
    .update({
      planned_closing_on: input.plannedClosingOn,
      actual_closing_on: input.actualClosingOn,
      actual_access_on: input.actualAccessOn,
    })
    .eq("id", input.propertyId)
    .select("id")
    .maybeSingle();
  if (property.error) throw property.error;

  let handoff: { targetHandoffOn: string | null; source: HandoffDateSource } | null = null;
  if (project.data) {
    const activeOwner = (project.data.modules ?? []).includes("active_owner");
    handoff = resolveHandoff({
      accessOn: input.actualAccessOn,
      activeOwner,
      current: project.data.target_handoff_on ?? null,
      currentSource: (project.data.target_handoff_source as HandoffDateSource) ?? "auto",
      typed: input.targetHandoffOn,
    });
    // One date, one meaning. The home carries the dates the rest of Resolve
    // reads, and the project keeps its own copy for the scope card — an edit
    // here writes BOTH, so no page shows an older version of the same date.
    const { error } = await supabase
      .from("onboarding_projects")
      .update({
        target_handoff_on: handoff.targetHandoffOn,
        target_handoff_source: handoff.source,
        planned_closing_on: input.actualClosingOn ?? input.plannedClosingOn,
        possession_on: input.actualAccessOn,
      })
      .eq("id", project.data.id);
    if (error) throw error;
  }

  await writeAudit({
    actorId: userId,
    action: "onboarding_milestones_saved",
    entityType: "property",
    entityId: input.propertyId,
    before: before.data,
    after: { ...input, targetHandoff: handoff },
  });

  // The one re-date step: access-paced work follows access, closing-tied
  // work (Pre-Close) follows closing. Hand-set and finished dates are kept.
  let redated = 0;
  let paced = 0;
  try {
    const schedule = await autopopulateProjectDeadlines(supabase, userId, input.propertyId);
    redated = schedule.dated;
    paced = schedule.paced;
  } catch (error) {
    // Dates saved; a recalculation clash must not lose the milestone edit.
    console.error("onboarding re-date skipped", error);
  }

  // A home already marked Active Owner starts its program on its own, through
  // the existing automatic enrollment. No extra switch for staff to press.
  const isActiveOwner =
    Boolean(project.data) &&
    ((project.data?.modules ?? []).includes("active_owner") || project.data?.owner_type === "Active Owner");
  if (isActiveOwner && (input.plannedClosingOn || input.actualClosingOn || input.actualAccessOn)) {
    const { enrollAutomatically } = await import("./onboarding-project.server");
    await enrollAutomatically(supabase, userId, input.propertyId, "closing_added");
  }

  return { ok: true as const, targetHandoffOn: handoff?.targetHandoffOn ?? null, source: handoff?.source ?? "auto", redated, paced };
}
