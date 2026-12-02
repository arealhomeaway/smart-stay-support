/**
 * The homeowner's ARHA contacts (server-only).
 *
 * The named escalation contacts come from the Welcome Packet and never change.
 * The day-to-day seats are resolved from the home's actual assignments, so a
 * homeowner sees the person really doing the work. Only the assigned person's
 * display name, work email, phone and optional contact preference cross to the homeowner, never ids or role internals.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { contactPhaseFor, contactProjectFor, contactsFor, type ContactProject, type ContactsView } from "./arha-contacts";
import { cleanContactMethod, type ContactMethod } from "./contact-preference";
import { ownerPropertyAccess } from "./owner-property-access.server";

type Client = SupabaseClient<Database>;

const HANDED_OFF = new Set(["ready", "launching", "launched", "live"]);

type DisplayContact = { name: string | null; email: string | null; phone: string | null; preferredContactMethod: ContactMethod | null };

async function displayContacts(admin: Client, ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map<string, DisplayContact>();
  let result = await admin
    .from("profiles")
    .select("id, full_name, email, phone, preferred_contact_method")
    .in("id", wanted);
  if (result.error && /column|schema cache/i.test(result.error.message)) {
    result = await admin.from("profiles").select("id, full_name, email, phone").in("id", wanted) as never;
  }
  if (result.error) throw result.error;
  const map = new Map<string, DisplayContact>();
  for (const row of (result.data ?? []) as unknown as Record<string, unknown>[]) {
    map.set(row["id"] as string, {
      name: (row["full_name"] as string | null)?.trim() || null,
      email: (row["email"] as string | null)?.trim() || null,
      phone: (row["phone"] as string | null)?.trim() || null,
      preferredContactMethod: cleanContactMethod(row["preferred_contact_method"] ?? null),
    });
  }
  return map;
}

async function seatHolder(admin: Client, code: string) {
  const { data, error } = await admin
    .from("functional_roles")
    .select("current_seat_holder")
    .eq("code", code)
    .eq("active", true)
    .maybeSingle();
  if (error) return null;
  return (data?.current_seat_holder as string | null) ?? null;
}

export async function loadOwnerContacts(
  supabase: Client,
  admin: Client,
  userId: string | null,
  programId: string | null,
  propertyId: string | null = null,
): Promise<ContactsView | null> {
  if (!programId) return null;

  const program = await admin
    .from("owner_programs")
    .select("status, completed_at, property_id")
    .eq("id", programId)
    .maybeSingle();
  if (program.error) throw program.error;
  if (!program.data) return null;

  const links = await admin
    .from("owner_program_properties")
    .select("property_id, inclusion_status, launch_status, archived_at")
    .eq("program_id", programId);
  if (links.error) throw links.error;

  const included = (links.data ?? []).filter(
    (l) => l.inclusion_status === "included" && l.archived_at == null,
  );
  // Never describe a home the caller may not reach.
  const reachable = userId
    ? (
        await Promise.all(
          included.map(async (l) =>
            (await ownerPropertyAccess(admin, userId, l.property_id as string)) ? l : null,
          ),
        )
      ).filter((l): l is (typeof included)[number] => Boolean(l))
    : included;

  if (propertyId && !reachable.some((link) => link.property_id === propertyId)) return null;
  const phaseLinks = propertyId ? reachable.filter((link) => link.property_id === propertyId) : reachable;
  const handedOff =
    phaseLinks.length > 0 &&
    phaseLinks.every((l) => HANDED_OFF.has(String(l.launch_status ?? "").toLowerCase()));

  const phase = contactPhaseFor({
    completedAt: (program.data.completed_at as string | null) ?? null,
    status: String(program.data.status ?? ""),
    handedOff,
  });

  const projects = reachable.length
    ? await admin
        .from("onboarding_projects")
        .select("property_id, project_manager, director, utility_manager")
        .in(
          "property_id",
          reachable.map((l) => l.property_id as string),
        )
    : { data: [], error: null };
  if (projects.error) throw projects.error;

  const project = contactProjectFor(
    (projects.data ?? []) as ContactProject[],
    propertyId,
    (program.data.property_id as string | null) ?? null,
  );
  const [directorSeat, coordinatorSeat] = await Promise.all([
    seatHolder(admin, "director_onboarding"),
    seatHolder(admin, "po_day"),
  ]);

  const projectManagerId = (project?.project_manager as string | null) ?? null;
  const utilityManagerId = (project?.utility_manager as string | null) ?? null;
  const directorId = (project?.director as string | null) ?? directorSeat;
  const people = await displayContacts(admin, [projectManagerId, utilityManagerId, directorId, coordinatorSeat]);
  const person = (id: string | null) => (id ? (people.get(id) ?? null) : null);

  return contactsFor(
    phase,
    {
      projectManager: person(projectManagerId)?.name ?? null,
      utilityManager: person(utilityManagerId)?.name ?? null,
      propertyCoordinator: person(coordinatorSeat)?.name ?? null,
      directorOfOnboarding: person(directorId)?.name ?? null,
    },
    {
      projectManager: person(projectManagerId),
      utilityManager: person(utilityManagerId),
      propertyCoordinator: person(coordinatorSeat),
      directorOfOnboarding: person(directorId),
    },
  );
}
