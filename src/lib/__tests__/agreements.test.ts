import { describe, expect, it } from "bun:test";
import { agreementLate, loaSignBy, pmaDueBy } from "../agreements";

describe("agreement due dates (#41)", () => {
  it("Utilities LOA is due 7 business days before planned closing", () => {
    expect(loaSignBy("2026-12-18")).toBe("2026-12-09"); // Fri closing → Wed the week before
  });
  it("PMA is due the business day after access", () => {
    expect(pmaDueBy("2026-12-04")).toBe("2026-12-07"); // Fri access → Mon
  });
  it("late only when past due and not signed", () => {
    expect(agreementLate("2026-12-07", false, "2026-12-08")).toBe(true);
    expect(agreementLate("2026-12-07", true, "2026-12-08")).toBe(false);
    expect(agreementLate("2026-12-07", false, "2026-12-07")).toBe(false);
  });
});
