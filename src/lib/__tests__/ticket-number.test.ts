import { describe, expect, it } from "bun:test";
import { ticketHash, ticketNumber } from "../ticket-number";

describe("ticket number format (#79)", () => {
  it("adds month and year after a dash", () => {
    expect(ticketNumber({ ref: 5262, created_at: "2026-12-03T14:04:42Z" })).toBe("5262-1226");
  });
  it("uses Central time for the month", () => {
    // 1 Jan 2027 03:00 UTC is still 31 Dec 2026 in Central time.
    expect(ticketNumber({ ref: 7, created_at: "2027-01-01T03:00:00Z" })).toBe("7-1226");
  });
  it("keeps counting up without padding or restarting", () => {
    expect(ticketHash({ ref: 11, created_at: "2026-11-15T12:00:00Z" })).toBe("#11-1126");
  });
  it("falls back to the plain number when no date is loaded", () => {
    expect(ticketNumber({ ref: 5262 })).toBe("5262");
  });
});
