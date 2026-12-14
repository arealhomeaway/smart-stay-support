import { describe, expect, it } from "bun:test";
import { HOME_FILTERS_EMPTY, matchesHomeFilters, homeFilterOptions, NOT_SET, parseHomeFilters } from "@/lib/my-tasks-home-filters";

const a = { property_id: "a", owner_type: "Active Owner", greater_area: "Tulsa", planned_closing_on: "2026-12-10" };
const b = { property_id: "b", owner_type: "Standard DFY", market: "OKC", planned_closing_on: null };

describe("My Tasks home filters (ticket #87)", () => {
  it("no picks shows every home", () => {
    expect(matchesHomeFilters(a, HOME_FILTERS_EMPTY)).toBe(true);
    expect(matchesHomeFilters(undefined, HOME_FILTERS_EMPTY)).toBe(true);
  });
  it("picks within one field are any-of, across fields all-of", () => {
    const f = { ...HOME_FILTERS_EMPTY, ownerType: ["Active Owner", "Standard DFY"], area: ["Tulsa"] };
    expect(matchesHomeFilters(a, f)).toBe(true);
    expect(matchesHomeFilters(b, f)).toBe(false);
  });
  it("area falls back to market and blanks match Not set", () => {
    expect(matchesHomeFilters(b, { ...HOME_FILTERS_EMPTY, area: ["OKC"] })).toBe(true);
    expect(matchesHomeFilters(b, { ...HOME_FILTERS_EMPTY, pma: [NOT_SET] })).toBe(true);
    expect(homeFilterOptions([a, b]).pma).toEqual([NOT_SET]);
  });
  it("closing range excludes homes without a closing date", () => {
    const f = { ...HOME_FILTERS_EMPTY, closeFrom: "2026-12-01", closeTo: "2026-12-31" };
    expect(matchesHomeFilters(a, f)).toBe(true);
    expect(matchesHomeFilters(b, f)).toBe(false);
  });
  it("bad stored values fall back to empty", () => {
    expect(parseHomeFilters({ area: [1, "Tulsa"], closeFrom: "x" })).toEqual({ ...HOME_FILTERS_EMPTY, area: ["Tulsa"] });
  });
});
