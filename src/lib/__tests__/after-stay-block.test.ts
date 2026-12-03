import { describe, expect, it } from "bun:test";
import { requiredTurnoverBlockDays as d } from "../after-stay-block";
describe("after-stay turnover block", () => {
  it("14 nights with pets needs 1 day", () => expect(d(14, true)).toBe(1));
  it("14 nights without pets needs none", () => expect(d(14, false)).toBe(0));
  it("21-59 no pets needs 1 day", () => expect(d(30, false)).toBe(1));
  it("21-59 pets needs 2 days", () => expect(d(59, true)).toBe(2));
  it("60+ needs 2 days", () => expect(d(60, false)).toBe(2));
  it("extending guest needs none", () => expect(d(90, true, true)).toBe(0));
});
