import { describe, expect, it } from "bun:test";
import { isOwnerTouchpoint, ownerHoldLabel } from "../owner-holds";

const h = (taskId: string, title: string, exceptionReason: string | null = null) => ({ taskId, touchpointTaskId: "p", touchpointTitle: title, exceptionReason });

describe("owner holds", () => {
  it("names the touchpoint the step waits on", () => {
    expect(ownerHoldLabel([h("a", "Mood board approval")], "a")).toBe("Waiting on owner: Mood board approval");
  });
  it("shows nothing when no hold is set", () => {
    expect(ownerHoldLabel([h("a", "Mood board approval")], "b")).toBeNull();
  });
  it("an authorised exception releases the hold", () => {
    expect(ownerHoldLabel([h("a", "Mood board approval", "Owner approved by phone")], "a")).toBeNull();
  });
  it("only owner touchpoints can hold steps", () => {
    expect(isOwnerTouchpoint({ owner_dependency: null, requires_owner_approval: false, opportunity: null })).toBe(false);
    expect(isOwnerTouchpoint({ owner_dependency: "business_decision" })).toBe(true);
  });
});
