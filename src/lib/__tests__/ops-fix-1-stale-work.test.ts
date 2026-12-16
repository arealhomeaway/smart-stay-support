import { describe, expect, it as test } from "bun:test";
import { readFileSync } from "node:fs";
import { requestStatus, statusChip, waitingText, viewOf, overnightQueueRows, SUPERVISOR_NO_ANSWER } from "../direct-bookings";
import { isEscalated } from "../team-queue";
import { coordinatorHomeOrder } from "../coordinator-home";
import { offerForHandoff } from "../shift-end-reminder";
import { isOldBacklogReview, reviewItem } from "../team-b-view";

const base = { created_at: "2026-12-01T10:00:00Z", owned_by: null, reply_sent_at: null, outcome: null, pending_approval: false };

describe("Ops Fix 1: Direct Bookings", () => {
  test("no reply and expired is Expired, in the Expired view", () => {
    const s = requestStatus({ ...base, expired_at: "2026-12-04T12:00:00Z" });
    expect(s).toBe("expired");
    expect(viewOf(s)).toBe("expired");
  });
  test("an outcome wins over expiry", () => {
    expect(requestStatus({ ...base, outcome: "not_booked", expired_at: "2026-12-04T12:00:00Z" })).toBe("not_booked");
  });
  test("waiting text uses minutes, hours, then days", () => {
    expect(waitingText(45)).toBe("Waiting 45 minutes");
    expect(waitingText(5 * 60)).toBe("Waiting 5 hours");
    expect(waitingText(3 * 1440 + 20)).toBe("Waiting 3 days");
  });
  test("supervisor message only while the alert is under 2 hours old", () => {
    const at = new Date("2026-12-01T12:00:00Z");
    expect(statusChip("waiting_approval", { ...base, approval_requested_at: "2026-12-01T11:00:00Z" }, at).text).toBe("Waiting for a supervisor");
    expect(statusChip("waiting_approval", { ...base, approval_requested_at: "2026-12-01T09:59:00Z" }, at).text).toBe(SUPERVISOR_NO_ANSWER);
  });
  test("overnight banner drops a request once its overnight window has ended", () => {
    const row = { id: "a", partner_name: null, company: null, subject: null, created_at: "2026-12-01T05:00:00Z", owned_by: null, reply_sent_at: null, outcome: null };
    const at = new Date("2026-12-01T13:00:00Z"); // 7 AM Central
    expect(overnightQueueRows([{ ...row, overnight_until: "2026-12-01T14:00:00Z" }], at)).toHaveLength(1);
    expect(overnightQueueRows([{ ...row, overnight_until: "2026-12-01T12:00:00Z" }], at)).toHaveLength(0);
  });
});

describe("Ops Fix 1: Escalated", () => {
  const t = { id: "1", status: "open", priority: "p2", reported_at: "2026-12-01T10:00:00Z", response_due_at: "2026-11-01T10:00:00Z" } as never;
  test("overdue alone with level none is not Escalated", () => {
    expect(isEscalated({ ...(t as object), escalation_level: "none" } as never)).toBe(false);
  });
  test("a person escalation is Escalated", () => {
    expect(isEscalated({ ...(t as object), escalation_level: "director" } as never)).toBe(true);
  });
});

describe("Ops Fix 1: Home order", () => {
  test("today, then overdue up to 7 days, then upcoming; older overdue left out", () => {
    const rows = [{ due: "2026-12-20" }, { due: "2026-12-01" }, { due: "2026-12-12" }, { due: "2026-12-15" }, { due: null }];
    expect(coordinatorHomeOrder(rows, "2026-12-15").map((r) => r.due)).toEqual(["2026-12-15", "2026-12-12", "2026-12-20", null]);
  });
});

describe("Ops Fix 1: Handoffs", () => {
  const now = new Date("2026-12-15T18:00:00Z");
  test("due in the next 24 hours is offered; more than 24 hours late is not", () => {
    expect(offerForHandoff({ status: "open", action_due_at: "2026-12-16T10:00:00Z" }, now)).toBe(true);
    expect(offerForHandoff({ status: "open", action_due_at: "2026-12-13T10:00:00Z" }, now)).toBe(false);
  });
  test("an arrival check whose check-in has passed is not offered", () => {
    expect(offerForHandoff({ status: "open", external_source: "ownerrez", external_id: "arrival:1", action_due_at: "2026-12-15T15:00:00Z" }, now)).toBe(false);
  });
});

describe("Ops Fix 1: Team B Old backlog", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  test("work finished more than 14 days ago is Old backlog", () => {
    expect(isOldBacklogReview("2026-11-29T12:00:00Z", now)).toBe(true); // finished Nov 28
    expect(isOldBacklogReview("2026-12-05T12:00:00Z", now)).toBe(false);
  });
  test("an open old review goes to the Old backlog tab", () => {
    expect(reviewItem({ source: "routine", id: "r", status: "due", due_at: "2026-11-01T00:00:00Z", title: "Fix", property: "", oldBacklog: true })?.tab).toBe("old");
  });
});

describe("Ops Fix 1: Oversight arrival totals", () => {
  test("both counts use the arrival test marker without an unsupported home join", () => {
    const source = readFileSync(new URL("../../components/operations/OverdueArrivalChecksCard.tsx", import.meta.url), "utf8");
    expect(source).not.toContain("properties!inner");
    expect(source.match(/\.eq\("is_test",\s*demoMode\)/g)).toHaveLength(2);
  });
});

describe("Ops Fix 1: one ticket-only count everywhere", () => {
  test("Home, both Queues and Oversight use the shared open-ticket population", () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    expect(read("../leadership-home.ts")).toContain("openOperationsTickets(");
    expect(read("../../routes/_authenticated/team-queue.tsx")).toContain("openOperationsTickets(data ?? []");
    expect(read("../../components/operations/useOperationsQueue.ts")).toContain("openOperationsTickets(tickets.data ?? [])");
    expect(read("../../routes/_authenticated/oversight.tsx")).toContain("openOperationsTickets(data");
  });
  test("Team B labels review counts separately and Team A keeps work orders outside ticket tabs", () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    const teamB = read("../../components/operations/TeamBQueue.tsx");
    expect(teamB).toContain("reviewCountOf(key)");
    expect(teamB).toContain("(view.reviewCounts as Record<string, number>)[key]");
    expect(teamB).toContain("workTable(view.reviewRows");
    const teamA = read("../../routes/_authenticated/team-queue.tsx");
    expect(teamA).toContain("out[tab] = filterTickets(t.mine, f).length;");
    expect(teamA).toContain('data-testid="separate-work-orders"');
  });
});
