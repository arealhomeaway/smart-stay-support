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
import { afterStayBlocks, type StayRow } from "../after-stay-block";
const s = (id: string, arrival: string, departure: string, o: Partial<StayRow> = {}): StayRow => ({ id, propertyId: "h", arrival, departure, pets: 0, isBlock: false, ownerStay: false, status: "active", ...o });
describe("after-stay blocks list", () => {
  it("30 night stay with no block needs one", () => expect(afterStayBlocks([s("a", "2026-12-01", "2026-12-31")], "2026-12-01", "2027-01-31")[0]?.state).toBe("needs_block"));
  it("a 1 day block on checkout covers a no-pet 30 night stay", () => expect(afterStayBlocks([s("a", "2026-12-01", "2026-12-31"), s("b", "2026-12-31", "2027-01-01", { isBlock: true })], "2026-12-01", "2027-01-31")[0]?.state).toBe("in_place"));
  it("a 1 day block is short for a 60 night stay", () => expect(afterStayBlocks([s("a", "2026-11-01", "2026-12-31"), s("b", "2026-12-31", "2027-01-01", { isBlock: true })], "2026-12-01", "2027-01-31")[0]?.state).toBe("short_block"));
  it("a same-day arrival is flagged", () => expect(afterStayBlocks([s("a", "2026-12-01", "2026-12-31"), s("c", "2026-12-31", "2027-01-05")], "2026-12-01", "2027-01-31")[0]?.state).toBe("arrival_conflict"));
  it("short stays and owner stays are left out", () => expect(afterStayBlocks([s("a", "2026-12-20", "2026-12-25"), s("o", "2026-11-01", "2026-12-31", { ownerStay: true })], "2026-12-01", "2027-01-31")).toHaveLength(0));
});
import { bookingPetHint } from "../after-stay-block";
describe("pet signal beyond pet count", () => {
  it("a pet deposit in the notes counts", () => expect(bookingPetHint({ notes: "9/22 - I requested a $300 cat deposit - mc" })).toBe(true));
  it("a pet fee charge counts", () => expect(bookingPetHint({ charges: [{ description: "Pet Fee" }] })).toBe(true));
  it("'no pets' in notes does not count", () => expect(bookingPetHint({ notes: "Guest confirmed no pets", charges: [{ description: "Rent" }] })).toBe(false));
  it("a 14 night stay with a pet hint needs a 1 day block", () => expect(afterStayBlocks([s("a", "2026-12-01", "2026-12-15", { pets: 0, petHint: true })], "2026-12-01", "2027-01-31")[0]?.requiredDays).toBe(1));
});
