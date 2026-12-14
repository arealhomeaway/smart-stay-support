import { describe, expect, it } from "bun:test";
import { byDay, goLiveDate, isReschedule, monthGrid, shiftMonth } from "@/lib/my-tasks-calendar";

describe("My Tasks calendar (ticket #87)", () => {
  it("grid covers the month in whole Sunday-first weeks", () => {
    const g = monthGrid("2026-12");
    expect(g[0]![0]!.date).toBe("2026-11-29");
    expect(g.at(-1)!.at(-1)!.date).toBe("2027-01-02");
    expect(g.flat().filter((d) => d.inMonth).length).toBe(31);
  });
  it("months roll over the year", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("go-live uses the committed date before the target", () => {
    expect(goLiveDate({ committed_handoff_on: "2027-01-05", target_handoff_on: "2027-01-10" })).toBe("2027-01-05");
    expect(goLiveDate({ target_handoff_on: "2027-01-10" })).toBe("2027-01-10");
    expect(goLiveDate({})).toBeNull();
  });
  it("tasks without a due date stay off the calendar", () => {
    const m = byDay([{ d: "2026-12-14" }, { d: null }], (t) => t.d);
    expect([...m.keys()]).toEqual(["2026-12-14"]);
  });
  it("dropping on the same day is not a change", () => {
    expect(isReschedule("2026-12-14", "2026-12-14")).toBe(false);
    expect(isReschedule("2026-12-14", "2026-12-15")).toBe(true);
    expect(isReschedule(null, "2026-12-15")).toBe(true);
  });
});
