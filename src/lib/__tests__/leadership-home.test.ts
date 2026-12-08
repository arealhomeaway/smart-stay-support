import { describe, expect, it } from "bun:test";
import {
  leadershipHomeFor,
  leadershipOperations,
  leadershipOnboarding,
  type LeadershipTicket,
} from "../leadership-home";
import type { HomeRow } from "../onboarding-home";

const ticket: LeadershipTicket = {
  id: "live",
  title: "Leak",
  priority: "p2",
  status: "open",
  created_at: "2026-12-08T12:00:00Z",
  functional_role_code: "po_day",
  due_on: "2026-12-07",
  properties: { lifecycle_status: "active_operations" },
};
describe("leadership Home", () => {
  it("gives Admin the leadership overview without giving a PC the leadership view", () => {
    expect(leadershipHomeFor(["admin"], {})).toBe(true);
    expect(leadershipHomeFor(["tech"], {})).toBe(false);
    expect(leadershipHomeFor(["manager"], { opsDirector: true })).toBe(true);
    expect(leadershipHomeFor(["onboarding"], { onboardingDirector: true })).toBe(true);
    expect(leadershipHomeFor(["owner"], {})).toBe(false);
  });
  it("excludes archived, imported backlog, demo and onboarding tickets from team health", () => {
    const result = leadershipOperations(
      [
        ticket,
        { ...ticket, id: "archive", archived_at: "2026-12-08" },
        { ...ticket, id: "held", import_hold: "backlog_review" },
        { ...ticket, id: "demo", is_demo: true },
        { ...ticket, id: "onboard", properties: { lifecycle_status: "onboarding" } },
      ],
      "2026-12-08",
      () => null,
    );
    expect(result.open.map((t) => t.id)).toEqual(["live"]);
    expect(result.teams.reduce((n, t) => n + t.open, 0)).toBe(1);
  });
  it("does not count waiting work as overdue or show assigned routine work as an important issue", () => {
    const result = leadershipOperations(
      [
        { ...ticket, status: "waiting", assigned_to: "pc" },
        { ...ticket, id: "routine", due_on: "2026-12-10", assigned_to: "pc" },
      ],
      "2026-12-08",
      () => "property_operations",
    );
    expect(result.overdue).toBe(0);
    expect(result.important).toEqual([]);
  });
  it("shows one important issue even when it is urgent, escalated, overdue and unclaimed", () => {
    const result = leadershipOperations(
      [{ ...ticket, priority: "p1", escalated_at: "2026-12-08" }],
      "2026-12-08",
      () => null,
    );
    expect(result.important.length).toBe(1);
    expect(result.urgent).toBe(1);
    expect(result.unclaimed).toBe(1);
  });
  it("uses all canonical ownership fields when deciding whether work is unclaimed", () => {
    const result = leadershipOperations(
      [{ ...ticket, record_owner: "pc", due_on: "2026-12-10" }],
      "2026-12-08",
      () => "property_operations",
    );
    expect(result.unclaimed).toBe(0);
    expect(result.important).toEqual([]);
  });
  it("shows only current onboarding homes with existing schedule and setup facts", () => {
    const home = {
      propertyId: "h",
      name: "1 Main St",
      isDemo: false,
      lifecycle: "active",
      schedule: { behind: true, days: 2, label: "2 days behind" },
      team: {
        pm: { id: "pm", name: "PM" },
        designer: { id: "d", name: "Design" },
        utilities: { id: "u", name: "Utilities" },
        director: null,
        stagers: [],
      },
      closed: true,
      committedOn: "2026-12-10",
      handoffOn: "2026-12-10",
      closingOn: null,
      hasPlan: true,
      projectId: "project",
      place: "Tulsa, OK",
      photo: null,
      activeOwner: false,
      ownerType: null,
      ownerName: null,
      status: null,
      invoiceStatus: null,
      pmaStatus: null,
      percentComplete: 20,
      stage: 3,
      possessionOn: null,
      estimateOn: null,
      endedOn: null,
      note: null,
      onTeam: false,
      followed: false,
      lateMine: 0,
      dueWeekMine: 0,
      ownerWaiting: 0,
      market: null,
      scope: null,
      utilityOption: null,
      hoa: false,
      breezeway: false,
      labels: [],
      ownerRezId: null,
    } satisfies HomeRow;
    const result = leadershipOnboarding(
      [
        home,
        { ...home, propertyId: "past", lifecycle: "handed_off" },
        { ...home, propertyId: "demo", isDemo: true },
      ],
      false,
      "2026-12-08",
    );
    expect(result.active.map((h) => h.propertyId)).toEqual(["h"]);
    expect(result.behind).toBe(1);
    expect(result.handoffs.length).toBe(1);
    expect(result.missing).toBe(0);
  });
});
