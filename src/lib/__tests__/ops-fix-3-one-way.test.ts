import { describe, expect, it as test } from "bun:test";
import { readFileSync } from "node:fs";
import { NEW_TICKET_TYPES, newTicketType, parseNewTicketSearch, startingTicketType } from "../new-ticket-types";
import { TEAM_A_TABS, TEAM_A_TAB_LABELS, parseTeamATab, teamATab } from "../team-a-view";
import { operationsQueueView, operationsTicketRow, type OperationsTicket } from "../operations-queue";
import { drawerNewTicketContext } from "@/components/nav/TicketDrawer";

const read = (p: string) => readFileSync(p, "utf8");

describe("Ops Fix 3: one New ticket form", () => {
  test("the type list covers both teams, in Emily's order", () => {
    expect(NEW_TICKET_TYPES.map((t) => t.label)).toEqual([
      "Guest complaint", "Cleaning complaint", "Lockout or access problem", "Booking or reservation issue",
      "Maintenance: guest-impacting (heat, AC, leak, power)", "Maintenance: standard", "Pest control",
      "Cleaning review", "Inspection review", "Lawn care review", "Other",
    ]);
  });
  test("each type uses an existing work type, so routing and response times are the existing rules", () => {
    expect(newTicketType("guest_complaint")!.workType(false)).toBe("Current or past guest request");
    expect(newTicketType("booking")!.workType(true)).toBe("Current or past guest request");
    expect(newTicketType("lockout")!.workType(false)).toBe("Lock offline or low-battery alert");
    expect(newTicketType("cleaning_complaint")!.workType(true)).toBe("Immediate cleaning need");
    expect(newTicketType("cleaning_complaint")!.workType(false)).toBe("Ongoing cleaning need");
    expect(newTicketType("other")!.workType(true)).toBeNull();
    expect(NEW_TICKET_TYPES.filter((t) => t.teamB).map((t) => t.key)).toEqual(["guest_impacting", "standard", "pest", "cleaning", "inspection", "lawn"]);
  });
  test("a launch context picks the starting type; with none the person chooses", () => {
    expect(startingTicketType({})).toBe("");
    expect(startingTicketType({ workOrder: "x" })).toBe("standard");
    expect(startingTicketType({ review: "x" })).toBe("standard");
    expect(startingTicketType({ departureReview: "x" })).toBe("cleaning_complaint");
    expect(startingTicketType({ type: "pest", workOrder: "x" })).toBe("pest");
  });
  test("old links keep the home, lead, review and work order passed in", () => {
    const id = "11111111-1111-1111-1111-111111111111";
    expect(parseNewTicketSearch({ property: "p", lead: "l", review: id, workOrder: id, from: "routine:1", junk: "x", type: "nope" }))
      .toEqual({ property: "p", lead: "l", from: "routine:1", review: id, workOrder: id });
    for (const path of ["/new-ticket", "/tickets/new", "/team-b/new-ticket"])
      expect(drawerNewTicketContext(`${path}?property=p&review=${id}`, "http://x")).toEqual({ property: "p", review: id });
    expect(drawerNewTicketContext("/tickets", "http://x")).toBeNull();
    for (const f of ["tickets.new.tsx", "team-b.new-ticket.tsx"])
      expect(read(`src/routes/_authenticated/${f}`)).toContain('throw redirect({ to: "/new-ticket", search, replace: true })');
  });
  test("every New ticket entry point opens the one form", () => {
    for (const f of ["src/components/AppShell.tsx", "src/components/operations/OperationsHeader.tsx", "src/components/operations/TeamBQueue.tsx",
      "src/components/leads/LeadDrawer.tsx", "src/components/routines/RoutineDrawer.tsx", "src/routes/_authenticated/routines.guest-review.$reviewId.tsx",
      "src/routes/_authenticated/tickets.$ticketId.tsx", "src/routes/_authenticated/welcome.tsx"]) {
      const s = read(f);
      expect(s).toContain("/new-ticket");
      expect(s).not.toContain('"/tickets/new"');
      expect(s).not.toContain("/team-b/new-ticket");
    }
  });
  test("the property picker lists only homes live in Operations", () => {
    const form = read("src/components/work-entry/NewTicketForm.tsx");
    expect(form).toContain('.filter((p) => p.id === context.property || (!p.archived_at && p.lifecycle_status !== "onboarding"))');
  });
  test("Team B types stay owned by the creator; the other types leave ownership to routing", () => {
    const form = read("src/components/work-entry/NewTicketForm.tsx");
    const teamB = form.slice(form.indexOf("const insertTeamB"), form.indexOf("const insertFromReview"));
    expect(teamB).toContain('assignment_source: "creator"');
    const ordinary = form.slice(form.indexOf("const insertOrdinary"), form.indexOf("const insertTeamB"));
    expect(ordinary).not.toContain("assigned_to:");
    expect(ordinary).toContain("response_due_at,");
  });
});

describe("Ops Fix 3: Team A queue on the Team B page design", () => {
  const t = (over: Record<string, unknown>) => ({ id: "t1", status: "open", priority: "p2", title: "x", ...over }) as unknown as OperationsTicket;
  test("four tabs in order, opening on Guest issues", () => {
    expect(TEAM_A_TABS.map((k) => TEAM_A_TAB_LABELS[k])).toEqual(["Guest issues", "Guest touch base", "Reviews and surveys", "Other"]);
    expect(parseTeamATab(undefined)).toBe("guest");
    expect(parseTeamATab("maintenance")).toBe("guest");
  });
  test("a ticket's tab comes from what opened it and its type", () => {
    const guest = { work_types: { name: "Current or past guest request" } };
    expect(teamATab({ id: "a", ...guest })).toBe("guest");
    expect(teamATab({ id: "a", ...guest }, new Set(["a"]))).toBe("touch");
    expect(teamATab({ id: "a", work_types: { name: "Tone-check call" } })).toBe("touch");
    expect(teamATab({ id: "a", work_types: { name: "Guest review, survey and rating logs" } })).toBe("reviews");
    expect(teamATab({ id: "a", ...guest, linked_feedback_id: "f" })).toBe("reviews");
    expect(teamATab({ id: "a", work_types: { name: "Arrival information" } })).toBe("guest");
    expect(teamATab({ id: "a", work_types: { name: "New booking request" } })).toBe("other");
    expect(teamATab({ id: "a", work_types: { name: "Property or owner information update" } })).toBe("other");
  });
  test("counts are tickets only, per Team A tab", () => {
    const rows = [
      operationsTicketRow(t({ id: "1", due_on: "2026-12-15" }), "A", { tab: "guest", sourceLabel: "Manual" }),
      operationsTicketRow(t({ id: "2", due_on: "2026-12-15" }), "B", { tab: "other", sourceLabel: "Email" }),
    ];
    const view = operationsQueueView(rows, "guest", "today", new Date("2026-12-15T18:00:00Z"), TEAM_A_TABS);
    expect(view.counts as Record<string, number>).toEqual({ guest: 1, touch: 0, reviews: 0, other: 1 });
    expect(view.ticketRows.map((r) => r.recordId)).toEqual(["1"]);
    expect(view.reviewRows).toEqual([]);
  });
  test("the page opens on Team A with no All team, Team B or Unassigned tabs, and keeps the overnight banner", () => {
    const route = read("src/routes/_authenticated/team-queue.tsx");
    expect(route).toContain('return search.team === "a" ? <TeamBQueue team="a" /> : <TeamBQueue />;');
    const page = read("src/components/operations/TeamBQueue.tsx");
    expect(page).toContain("{teamA && role.can('direct_bookings_work') && <OvernightDirectBookings demoMode={demoMode} />}");
    expect(read("src/components/operations/useOperationsQueue.ts")).toContain("=== (teamA ? 'guest_experience' : 'property_operations')");
  });
});

describe("Ops Fix 3: Home rows open the item itself", () => {
  test("a booking request row links straight to the request", () => {
    const home = read("src/components/home/CoordinatorHome.tsx");
    expect(home).toContain('<Link to="/direct-bookings/$requestId" params={{ requestId: r.id }}>');
    expect(home).not.toContain("kind: 'booking'");
  });
});
