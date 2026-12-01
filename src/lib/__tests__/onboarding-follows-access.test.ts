import { describe, expect, it } from "bun:test";
import { followsAccess } from "../onboarding-schedule.server";

describe("one date save: Pre-Close stays tied to closing", () => {
  it("never re-paces Pre-Close work from access", () => {
    expect(followsAccess({ stage: "Pre-Close", schedule_anchor: "actual_access" })).toBe(false);
  });
  it("never re-paces work following a closing date", () => {
    expect(followsAccess({ stage: "Setup & Staging", schedule_anchor: "planned_closing" })).toBe(false);
  });
  it("re-paces access work after closing", () => {
    expect(followsAccess({ stage: "Setup & Staging", schedule_anchor: "actual_access" })).toBe(true);
  });
});
