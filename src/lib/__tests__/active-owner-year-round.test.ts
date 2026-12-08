import { describe, expect, it } from "bun:test";
import { calendarWorkYearTotals, ownerWorkYear } from "@/lib/owner-participation";
import { historyTotals, historyYearTotals, type WorkHistoryRow } from "@/lib/owner-work-history";
import { ownerWorkRows, type OwnerWorkOrder } from "@/lib/owner-home-records";
import { isRepeatableCard, recentReviewMonths, repeatCloseLabel, repeatSourceField } from "@/lib/active-owner-meetings";
import { portalCardView, type PortalPlanCard } from "@/lib/ao-ui";

const historyRow = (id: string, date: string, minutes: number, superseded = false): WorkHistoryRow => ({
  id, entryId: id, saveId: id, source: "plan", cardId: "card", title: "Review", kind: "Card",
  date, savedAt: `${date}T12:00:00Z`, activity: "Real review", minutes, superseded, actorId: "owner",
  values: {}, files: [], paths: [], propertyIds: ["home"], flagged: false,
});
const order = (id: string, ticket: string | null): OwnerWorkOrder => ({
  id, property_id: "home", linked_ticket_id: ticket, status: "Created", scheduled_date: null, created_at: null, finished_at: null,
});
const plan = (code: string, sources: { key: string; label: string; date: string }[]): PortalPlanCard => ({
  plan_card_id: "plan", property_id: "home", code, title: code, opens_text: "", what_text: "", output_fields: [],
  join_outcome: "open", unlocked_at: "2026-12-01", expired_at: null, owner_completed_at: null,
  repeat_rule: code === "A14" ? "stay_manual_close" : "monthly_manual_close", source_options: sources,
});

describe("Active Owner year-round work", () => {
  it("counts December 27 work entered January 4 in the previous work year", () => {
    expect(ownerWorkYear("2026-12-27")).toBe("2026");
    expect(calendarWorkYearTotals([{ entry_date: "2026-12-27", minutes: 90 }])).toEqual([{ year: "2026", minutes: 90 }]);
  });

  it("shows each work year separately without adding later work to the 2026 goal", () => {
    const rows = [historyRow("a", "2026-12-27", 90), historyRow("b", "2027-01-02", 60)];
    expect(historyYearTotals(rows)).toEqual([{ year: "2026", minutes: 90 }, { year: "2027", minutes: 60 }]);
    expect(historyTotals(rows, ["2026"]).hours).toBe(1.5);
  });

  it("keeps only the current correction in each work-year total", () => {
    expect(historyYearTotals([historyRow("a", "2026-12-27", 90, true), historyRow("b", "2026-12-28", 30)])).toEqual([{ year: "2026", minutes: 30 }]);
  });

  it("recognizes all three approved repeat families and their source fields", () => {
    expect(isRepeatableCard({ repeat_rule: "weekly_manual_close" })).toBe(true);
    expect(isRepeatableCard({ repeat_rule: "monthly_manual_close" })).toBe(true);
    expect(isRepeatableCard({ repeat_rule: "stay_manual_close" })).toBe(true);
    expect(isRepeatableCard({ repeat_rule: "once" })).toBe(false);
    expect(repeatSourceField("N10")).toBe("sourceMonth");
    expect(repeatSourceField("A66")).toBe("sourceMonth");
    expect(repeatSourceField("A14")).toBe("sourceStay");
    expect(repeatCloseLabel("stay_manual_close")).toBe("This was my last after-stay review");
    expect(recentReviewMonths("2027-01-04")[0]?.key).toBe("2027-01");
  });

  it("keeps a linked Ticket and work order together and preserves standalone work", () => {
    const result = ownerWorkRows([{ id: "ticket" }], [order("linked", "ticket"), order("standalone", null)]);
    expect(result.ticketRows).toHaveLength(1);
    expect(result.ticketRows[0]?.orders.map((row) => row.id)).toEqual(["linked"]);
    expect(result.standalone.map((row) => row.id)).toEqual(["standalone"]);
  });

  it("does not ask for guest or after-stay reviews without a real source", () => {
    expect(portalCardView(plan("N10", [])).kind).toBe("locked");
    expect(portalCardView(plan("A14", [])).kind).toBe("locked");
    expect(portalCardView(plan("N10", [{ key: "2026-11", label: "November 2026", date: "2026-11-01" }])).kind).toBe("open");
    expect(portalCardView(plan("A14", [{ key: "stay", label: "Stay", date: "2026-11-01" }])).kind).toBe("open");
  });
});
