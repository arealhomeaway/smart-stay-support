import { currentOwnerId } from "./matters";
import {
  liveOperationsTicket,
  operationsTicketTeam,
  type OperationsTicket,
} from "./operations-queue";
import { dueDateOf } from "./team-b-view";
import { OPEN_STATUSES } from "./tickets";
import { missingSetup, tileMatches, type HomeRow } from "./onboarding-home";
import type { AccessSeats, AppRole } from "./permissions";

/** Presentation only: the same live population and ownership used by the Queue. */
export function leadershipHomeFor(roles: AppRole[], seats: AccessSeats): boolean {
  return roles.includes("admin") || seats.opsDirector === true || seats.onboardingDirector === true;
}

export type LeadershipTicket = OperationsTicket & {
  escalated_at?: string | null;
  next_action?: string | null;
  next_action_due_at?: string | null;
  next_review_at?: string | null;
  waiting_reason?: string | null;
};

export function leadershipOperations(
  tickets: LeadershipTicket[],
  today: string,
  ownerTeam: (id: string | null) => string | null,
  demo = false,
) {
  const open = tickets.filter(
    (t) =>
      Boolean(t.is_demo) === demo &&
      liveOperationsTicket(demo ? { ...t, is_demo: false } : t) &&
      OPEN_STATUSES.includes(t.status),
  );
  const waiting = (t: LeadershipTicket) => t.status === "waiting" || t.status === "awaiting_guest";
  const overdue = (t: LeadershipTicket) =>
    !waiting(t) && Boolean(dueDateOf(t) && String(dueDateOf(t)) < today);
  const escalated = (t: LeadershipTicket) => Boolean(t.escalated_at);
  const important = open.filter(
    (t) => t.priority === "p1" || escalated(t) || overdue(t) || !currentOwnerId(t),
  );
  const rank = (t: LeadershipTicket) =>
    t.priority === "p1" ? 0 : escalated(t) ? 1 : overdue(t) ? 2 : 3;
  const teams = ["guest_experience", "property_operations", null].map((team) => {
    const rows = open.filter((t) => {
      const resolved = operationsTicketTeam(t, ownerTeam(currentOwnerId(t)));
      return (
        (resolved === "guest_experience" || resolved === "property_operations"
          ? resolved
          : null) === team
      );
    });
    return {
      team,
      open: rows.length,
      urgent: rows.filter((t) => t.priority === "p1").length,
      overdue: rows.filter(overdue).length,
      unclaimed: rows.filter((t) => !currentOwnerId(t)).length,
      waiting: rows.filter(waiting).length,
    };
  });
  return {
    open,
    teams,
    important: important.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (dueDateOf(a) ?? "9999").localeCompare(dueDateOf(b) ?? "9999") ||
        a.id.localeCompare(b.id),
    ),
    urgent: open.filter((t) => t.priority === "p1").length,
    overdue: open.filter(overdue).length,
    unclaimed: open.filter((t) => !currentOwnerId(t)).length,
    escalated: open.filter(escalated).length,
    reason: (t: LeadershipTicket) =>
      [
        t.priority === "p1" ? "Right now" : "",
        escalated(t) ? "Escalated" : "",
        overdue(t) ? `Past due ${dueDateOf(t)}` : "",
        !currentOwnerId(t) ? "Unclaimed" : "",
      ]
        .filter(Boolean)
        .join(" · "),
  };
}

export function leadershipOnboarding(rows: HomeRow[], demo: boolean, today: string) {
  const active = rows.filter(
    (r) => r.isDemo === demo && (r.lifecycle === "active" || r.lifecycle === "upcoming"),
  );
  const attention = active.filter(
    (r) =>
      tileMatches("behind", r, today) ||
      tileMatches("missing_setup", r, today) ||
      tileMatches("closing_no_pm", r, today),
  );
  return {
    active,
    behind: active.filter((r) => tileMatches("behind", r, today)).length,
    missing: active.filter((r) => tileMatches("missing_setup", r, today)).length,
    handoffs: active.filter((r) => tileMatches("handoffs_14", r, today)),
    attention: attention.sort(
      (a, b) =>
        Number(b.schedule.behind) - Number(a.schedule.behind) ||
        (a.handoffOn ?? "9999").localeCompare(b.handoffOn ?? "9999") ||
        a.name.localeCompare(b.name),
    ),
    reason: (r: HomeRow) =>
      [
        r.schedule.behind ? r.schedule.label : "",
        missingSetup(r).length ? `Missing: ${missingSetup(r).join(", ")}` : "",
        tileMatches("closing_no_pm", r, today) ? "Closing soon without a PM or plan" : "",
      ]
        .filter(Boolean)
        .join(" · "),
  };
}
