import { describe, expect, it } from "bun:test";
import { stageLabel } from "@/lib/onboarding";
import { PAGE_STAGE_NAMES } from "@/lib/onboarding-home-page";
import { SIX_STAGES } from "@/lib/onboarding-board";

describe("one set of six stage names (#68)", () => {
  it("home page and board share the same list", () => {
    expect(PAGE_STAGE_NAMES).toBe(SIX_STAGES);
  });
  it("standard plan stages read as themselves, not an old phase", () => {
    expect(stageLabel("Pre-Close")).toBe("Pre-Close");
    expect(stageLabel("Ordering & Repairs")).toBe("Ordering & Repairs");
  });
  it("older stored stages read as their six stage", () => {
    expect(stageLabel("phase4_purchasing")).toBe("Ordering & Repairs");
    expect(stageLabel("Furnishing & Prep")).toBe("Setup & Staging");
  });
});
