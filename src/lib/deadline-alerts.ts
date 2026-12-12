/**
 * Time-based alerts: the three things that go wrong quietly.
 *
 * A ticket's SLA clock running out, a vendor who never acknowledged or never
 * arrived, and a claim deadline closing in are all conditions that nothing
 * "happens" to — no row changes at the moment they become true. They are
 * therefore evaluated on a pass rather than by a trigger.
 *
 * Every rule here is pure and derived from what is already recorded. Each
 * alert fires once per record per stage; the stage lives in the alert kind so
 * a warning and the breach that follows it are two distinct, single-shot
 * notices rather than a repeating nag.
 */

import { deadlineLine, filingAlertDue, plainDate, reminderLink, reminderRecipient } from "@/lib/claim-coordinator";
import { ticketHash } from "./ticket-number";

export const ALERT_KINDS = [
  "sla_response_warning",
  "sla_response_breached",
  "sla_action_warning",
  "sla_action_breached",
  "vendor_no_acknowledgment",
  "vendor_missed_eta",
  "claim_deadline_soon",
  "claim_deadline_passed",
  "claim_filing_reminder",
  "claim_filing_overdue",
] as const;

/** Claim filing alerts: once per claim and deadline date, whoever holds the claim. */
export const CLAIM_FILING_ALERT_KINDS = ["claim_filing_reminder", "claim_filing_overdue"] as const;

export type AlertKind = (typeof ALERT_KINDS)[number];

export type DeadlineAlert = {
  kind: AlertKind;
  userId: string;
  title: string;
  body: string;
  entityType: "ticket" | "work_order" | "claim";
  entityId: string;
  linkPath: string;
  priority: "normal" | "urgent";
  isDemo: boolean;
};

/** How much warning the team gets before a clock runs out. */
export const SLA_WARNING_MINUTES = 30;
/** How many days before a claim deadline the reminder goes out. */
export const CLAIM_WARNING_DAYS = 3;

export type TicketForAlerts = {
  id: string;
  ref?: string | number | null;
  created_at?: string | null;
  reported_at?: string | null;
  title?: string | null;
  status: string;
  priority?: string | null;
  assigned_to?: string | null;
  acknowledged_at?: string | null;
  action_started_at?: string | null;
  response_due_at?: string | null;
  action_due_at?: string | null;
  is_demo?: boolean | null;
};

export type WorkOrderForAlerts = {
  id: string;
  ticket_id?: string | null;
  title?: string | null;
  assigned_to?: string | null;
  closed_at?: string | null;
  vendor_name?: string | null;
  vendor_contacted_at?: string | null;
  vendor_acknowledged_at?: string | null;
  vendor_eta_at?: string | null;
  vendor_arrived_at?: string | null;
  acknowledge_minutes?: number | null;
  is_demo?: boolean | null;
};

export type ClaimForAlerts = {
  id: string;
  ref?: string | null;
  title?: string | null;
  stage: string;
  assigned_to?: string | null;
  deadline_on?: string | null;
  deadline_source?: string | null;
  deadline_verified?: boolean | null;
  is_demo?: boolean | null;
};

const CLOSED_TICKET_STATUSES = ["resolved", "closed", "deleted"];
const CLOSED_CLAIM_STAGES = ["recovered", "denied", "withdrawn", "closed", "decided"];

function minutesUntil(when: string | null | undefined, now: Date): number | null {
  if (!when) return null;
  const at = new Date(when).getTime();
  if (Number.isNaN(at)) return null;
  return Math.round((at - now.getTime()) / 60_000);
}

function lateBy(minutes: number): string {
  const late = Math.abs(minutes);
  if (late < 60) return `${late} minute${late === 1 ? "" : "s"}`;
  const hours = Math.round(late / 60);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

function ticketName(ticket: TicketForAlerts) {
  return ticket.ref ? `${ticketHash(ticket)} · ${ticket.title ?? "Ticket"}` : (ticket.title ?? "Ticket");
}

/** Response and action-start clocks, warned once and breached once. */
export function ticketSlaAlerts(tickets: TicketForAlerts[], now = new Date()): DeadlineAlert[] {
  const alerts: DeadlineAlert[] = [];
  for (const ticket of tickets) {
    if (CLOSED_TICKET_STATUSES.includes(ticket.status)) continue;
    if (!ticket.assigned_to) continue;

    const clocks = [
      {
        due: ticket.response_due_at,
        satisfied: ticket.acknowledged_at,
        name: "Acknowledgement",
        warning: "sla_response_warning" as const,
        breached: "sla_response_breached" as const,
      },
      {
        due: ticket.action_due_at,
        satisfied: ticket.action_started_at,
        name: "Work start",
        warning: "sla_action_warning" as const,
        breached: "sla_action_breached" as const,
      },
    ];

    for (const clock of clocks) {
      if (clock.satisfied) continue;
      const minutes = minutesUntil(clock.due, now);
      if (minutes === null) continue;
      const urgent = ticket.priority === "p1";

      if (minutes < 0) {
        alerts.push({
          kind: clock.breached,
          userId: ticket.assigned_to,
          title: `${clock.name} time has run out: ${ticketName(ticket)}`,
          body: `${clock.name.toLowerCase()} was due ${lateBy(minutes)} ago and has not happened yet. Take the next step or hand it to someone who can.`,
          entityType: "ticket",
          entityId: ticket.id,
          linkPath: `/tickets/${ticket.id}`,
          priority: "urgent",
          isDemo: Boolean(ticket.is_demo),
        });
      } else if (minutes <= SLA_WARNING_MINUTES) {
        alerts.push({
          kind: clock.warning,
          userId: ticket.assigned_to,
          title: `${clock.name} due in ${minutes} minute${minutes === 1 ? "" : "s"} · ${ticketName(ticket)}`,
          body: `The clock on this one is nearly out. ${clock.name} is still outstanding.`,
          entityType: "ticket",
          entityId: ticket.id,
          linkPath: `/tickets/${ticket.id}`,
          priority: urgent ? "urgent" : "normal",
          isDemo: Boolean(ticket.is_demo),
        });
      }
    }
  }
  return alerts;
}

/**
 * Vendor dispatch that did not land: contacted with no acknowledgement inside
 * the window, or an arrival time that came and went with nobody on site.
 */
export function vendorDispatchAlerts(
  workOrders: WorkOrderForAlerts[],
  now = new Date(),
  defaultAcknowledgeMinutes = 60,
): DeadlineAlert[] {
  const alerts: DeadlineAlert[] = [];
  for (const wo of workOrders) {
    if (wo.closed_at) continue;
    if (!wo.assigned_to) continue;
    const vendor = wo.vendor_name ?? "The vendor";
    const job = wo.title ?? "Work order";

    const window = wo.acknowledge_minutes ?? defaultAcknowledgeMinutes;
    const sinceContact = wo.vendor_contacted_at
      ? -(minutesUntil(wo.vendor_contacted_at, now) ?? 0)
      : null;

    if (!wo.vendor_acknowledged_at && sinceContact !== null && sinceContact > window) {
      alerts.push({
        kind: "vendor_no_acknowledgment",
        userId: wo.assigned_to,
        title: `No word back from ${vendor} · ${job}`,
        body: `${vendor} was contacted ${lateBy(sinceContact)} ago and has not confirmed. Chase it or move to the backup vendor.`,
        entityType: "work_order",
        entityId: wo.id,
        // Opens the exact work order's ticket (Emily, Nov 7, 2026).
        linkPath: wo.ticket_id ? `/tickets/${wo.ticket_id}` : `/work-orders?open=${wo.id}`,
        priority: "urgent",
        isDemo: Boolean(wo.is_demo),
      });
      continue;
    }

    const untilEta = minutesUntil(wo.vendor_eta_at, now);
    if (!wo.vendor_arrived_at && untilEta !== null && untilEta < 0) {
      alerts.push({
        kind: "vendor_missed_eta",
        userId: wo.assigned_to,
        title: `${vendor} missed the arrival time: ${job}`,
        body: `The arrival time passed ${lateBy(untilEta)} ago with no arrival recorded. Get a new time or dispatch a backup.`,
        entityType: "work_order",
        entityId: wo.id,
        linkPath: `/work-orders?open=${wo.id}`,
        priority: "urgent",
        isDemo: Boolean(wo.is_demo),
      });
    }
  }
  return alerts;
}

function daysUntilDate(deadline: string, now: Date): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  const [y, m, d] = deadline.split("-").map(Number);
  const due = Date.UTC(y!, m! - 1, d!);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((due - today) / 86_400_000);
}

/**
 * Claim filing alerts. The reminder (approved Nov 18): one in-app notice from 3 days before the
 * filing deadline (Chicago) through the day before. The overdue alert (approved Nov 23): one
 * in-app notice on the day after the deadline only. Both only before Submitted, to the claim
 * owner or else the Operations Supervisor (for a demo claim, the designated demo stand-in), and
 * never for a deadline that still needs verification. The link carries the deadline date, so a
 * changed deadline gets its own reminder and its own overdue alert, and an old date never fires.
 * Normal priority: no urgency, no email.
 */
export function claimDeadlineAlerts(
  claims: ClaimForAlerts[],
  now = new Date(),
  supervisorId: string | null = null,
  demoSupervisorId: string | null = null,
): DeadlineAlert[] {
  const alerts: DeadlineAlert[] = [];
  for (const claim of claims) {
    const due = filingAlertDue(claim, now);
    if (!due) continue;
    const userId = reminderRecipient(claim.assigned_to, claim.is_demo ? demoSupervisorId : supervisorId);
    if (!userId) continue;
    const name = claim.ref ? `${claim.ref} · ${claim.title ?? "Claim"}` : (claim.title ?? "Claim");
    alerts.push({
      kind: due === "reminder" ? "claim_filing_reminder" : "claim_filing_overdue",
      userId,
      title: due === "reminder" ? `${deadlineLine(claim)} · ${name}` : `Not filed by ${plainDate(claim.deadline_on!)} · ${name}`,
      body:
        due === "reminder"
          ? "File this claim with the platform before the deadline."
          : "The filing deadline passed yesterday. File this claim with the platform as soon as you can.",
      entityType: "claim",
      entityId: claim.id,
      linkPath: reminderLink(claim.id, claim.deadline_on!),
      priority: "normal",
      isDemo: Boolean(claim.is_demo),
    });
  }
  return alerts;
}

/** One alert per person, record and stage — the key the pass dedupes on. */
export function alertKey(alert: Pick<DeadlineAlert, "kind" | "userId" | "entityId"> & { linkPath?: string | null }) {
  // A claim filing alert fires once per claim and deadline date, whoever holds it.
  if ((CLAIM_FILING_ALERT_KINDS as readonly string[]).includes(alert.kind)) return `${alert.kind}::${alert.linkPath ?? ""}`;
  return `${alert.kind}::${alert.userId}::${alert.entityId}`;
}

/** Drops anything already sent, and any duplicate inside this same pass. */
export function newAlerts(alerts: DeadlineAlert[], alreadySent: Set<string>): DeadlineAlert[] {
  const seen = new Set<string>();
  const out: DeadlineAlert[] = [];
  for (const alert of alerts) {
    const key = alertKey(alert);
    if (alreadySent.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(alert);
  }
  return out;
}
