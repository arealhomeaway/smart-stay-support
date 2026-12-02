import { describe, expect, it } from "bun:test";
import { applyFilters, filterOptions, nextSort, optionalCell, parseHomeSearch, sortRows, type HomeRow } from "../onboarding-home";
import { cleanAmount, cleanLink } from "../onboarding-budget-facts";

const base = { pmaStatus: null, percentComplete: null, stage: 1, closingOn: null, handoffOn: null, committedOn: null, invoiceStatus: null, lifecycle: "active", team: { pm: null, designer: null, utilities: null, director: null, stagers: [] } };
const r = (name: string, o: Partial<HomeRow>) => ({ ...base, name, ...o }) as unknown as HomeRow;
const A = r("A", { percentComplete: 80, pmaStatus: "Signed", closingOn: "2026-11-05", stage: 3 });
const B = r("B", { percentComplete: 20, closingOn: "2026-12-01", stage: 1 });
const C = r("C", { percentComplete: null });

describe("Onboarding Home table columns (#52)", () => {
  it("sorts ascending, descending, then off; empty last", () => {
    expect(sortRows([C, B, A], "pct").map((x) => x.name)).toEqual(["B", "A", "C"]);
    expect(sortRows([C, B, A], "-pct").map((x) => x.name)).toEqual(["A", "B", "C"]);
    expect(nextSort(undefined, "pct")).toBe("pct");
    expect(nextSort("pct", "pct")).toBe("-pct");
    expect(nextSort("-pct", "pct")).toBe(undefined);
    expect(parseHomeSearch({ sort: "-closing" }).sort).toBe("-closing");
    expect(parseHomeSearch({ sort: "bogus" }).sort).toBe(undefined);
  });
  it("filters by PMA status, stage, % band and closing month", () => {
    expect(applyFilters([A, B, C], { pma: "Signed" })).toEqual([A]);
    expect(applyFilters([A, B, C], { pct: "75" })).toEqual([A]);
    expect(applyFilters([A, B, C], { closing: "2026-12" })).toEqual([B]);
    expect(filterOptions("stage", [A, B]).map((o) => o.label)).toEqual(["Intake", "Ordering & Repairs"]);
  });
  it("shows % complete and stage cells", () => {
    expect(optionalCell("pct", A)).toBe("80%");
    expect(optionalCell("stage_name", A)).toBe("Ordering & Repairs");
  });
});

describe("Budget & Invoices values (#53)", () => {
  it("cleans amounts and refuses words", () => {
    expect(cleanAmount("$18,500.50")).toBe("18500.50");
    expect(cleanAmount("  ")).toBeNull();
    expect(() => cleanAmount("abc")).toThrow();
  });
  it("accepts only web links", () => {
    expect(cleanLink("https://x.com/a")).toBe("https://x.com/a");
    expect(() => cleanLink("javascript:alert(1)")).toThrow();
  });
});
