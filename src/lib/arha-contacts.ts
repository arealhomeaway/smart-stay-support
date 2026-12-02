/**
 * Who the homeowner talks to, and when.
 *
 * Escalation contacts are roles only, reached through the company's shared
 * phone number and info email: during onboarding the homeowner's day-to-day
 * traffic runs through their project manager and utility manager, and after
 * handoff through their property coordinator and the Director of Onboarding.
 */

import type { ContactMethod } from "./contact-preference";

/** The company's shared contact details, used for every escalation role. */
export const ARHA_SHARED_EMAIL = "info@arealhomeaway.com";
export const ARHA_SHARED_PHONE = "405-415-2898";

export type ArhaContact = {
  name: string;
  role: string;
  email: string;
  phone: string | null;
  /** How the homeowner should use this person. */
  use: string;
};

export const KATI: ArhaContact = {
  name: "Director of Onboarding",
  role: "A Real Home Away",
  email: ARHA_SHARED_EMAIL,
  phone: ARHA_SHARED_PHONE,
  use: "Escalations on design, setup, owner communications and handoff.",
};

export const EMILY: ArhaContact = {
  name: "Chief Operating Officer",
  role: "A Real Home Away",
  email: ARHA_SHARED_EMAIL,
  phone: ARHA_SHARED_PHONE,
  use: "Escalations on program oversight, expectations and concerns during the program year.",
};

export const JAMES: ArhaContact = {
  name: "Chief Financial Officer",
  role: "A Real Home Away",
  email: ARHA_SHARED_EMAIL,
  phone: ARHA_SHARED_PHONE,
  use: "Invoicing, billing questions and ongoing owner concerns after the year-end closeout.",
};

export type ContactPhase = "onboarding" | "post_handoff" | "after_closeout";

export type ContactSeat = {
  /** The role, e.g. "Your project manager". */
  seat: string;
  /** Resolved name where ARHA has recorded one. */
  name: string | null;
  note: string;
  /** The assigned person's own saved work contact details. */
  email: string | null;
  phone: string | null;
  preferredContactMethod: ContactMethod | null;
};

export type ContactsView = {
  phase: ContactPhase;
  /** Who the homeowner works with day to day in this phase. */
  dayToDay: ContactSeat[];
  /** Named people to escalate to. */
  escalation: ArhaContact[];
  /** Set only after the year-end closeout. */
  primary: ArhaContact | null;
};

export type ContactLeads = {
  projectManager?: string | null;
  utilityManager?: string | null;
  propertyCoordinator?: string | null;
  directorOfOnboarding?: string | null;
};

export type ContactDetails = { email: string | null; phone: string | null; preferredContactMethod?: ContactMethod | null };
export type ContactDetailLeads = Partial<Record<keyof ContactLeads, ContactDetails | null>>;

export type ContactProject = { property_id: string; project_manager: string | null; director: string | null; utility_manager: string | null };

/** One home's team, never whichever project a multi-home program happens to return first. */
export function contactProjectFor(
  projects: ContactProject[],
  selectedPropertyId: string | null,
  primaryPropertyId: string | null,
): ContactProject | null {
  if (selectedPropertyId) return projects.find((p) => p.property_id === selectedPropertyId) ?? null;
  return projects.find((p) => p.property_id === primaryPropertyId) ?? projects[0] ?? null;
}

function seat(
  label: string,
  name: string | null | undefined,
  note: string,
  details: ContactDetails | null = null,
): ContactSeat {
  return {
    seat: label,
    name: name?.trim() || null,
    note,
    email: details?.email?.trim() || null,
    phone: details?.phone?.trim() || null,
    preferredContactMethod: details?.preferredContactMethod ?? null,
  };
}

/** Which contacts apply, given where the program is. */
export function contactsFor(
  phase: ContactPhase,
  leads: ContactLeads = {},
  details: ContactDetailLeads = {},
): ContactsView {
  if (phase === "after_closeout")
    return {
      phase,
      dayToDay: [
        seat(
          "Your property coordinator",
          leads.propertyCoordinator,
          "Day-to-day care of your home under your management agreement.",
          details.propertyCoordinator,
        ),
      ],
      escalation: [EMILY],
      primary: JAMES,
    };

  if (phase === "post_handoff")
    return {
      phase,
      dayToDay: [
        seat(
          "Your property coordinator",
          leads.propertyCoordinator,
          "Your first call for guests, maintenance and day-to-day questions once the home is listed.",
          details.propertyCoordinator,
        ),
        seat(
          "Director of Onboarding",
          leads.directorOfOnboarding ?? KATI.name,
          "Continued management of the property after listing.",
          details.directorOfOnboarding,
        ),
      ],
      escalation: [EMILY],
      primary: null,
    };

  return {
    phase,
    dayToDay: [
      seat(
        "Your project manager",
        leads.projectManager,
        "Runs your setup plan and brings you the decisions that need you.",
        details.projectManager,
      ),
      seat(
        "Your utility manager",
        leads.utilityManager,
        "Handles electric, gas, water, trash and internet for your home.",
        details.utilityManager,
      ),
    ],
    escalation: [KATI, EMILY],
    primary: null,
  };
}

/** Phase from the program's own state — no new field for staff to maintain. */
export function contactPhaseFor(input: {
  completedAt: string | null;
  status: string;
  handedOff: boolean;
}): ContactPhase {
  if (input.completedAt || input.status === "complete") return "after_closeout";
  return input.handedOff ? "post_handoff" : "onboarding";
}
