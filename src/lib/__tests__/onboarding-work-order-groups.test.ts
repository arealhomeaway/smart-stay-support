import { describe, expect, it } from "bun:test";
import { groupWorkOrders, matchBreezewayTemplate, workOrderGroup } from "../onboarding-breezeway";

describe("Help #74 template match", () => {
  const t = [{ id: 1, name: "Install TV Mounts" }, { id: 2, name: "Install Curtain Rods" }, { id: 3, name: "Deep Clean" }];
  it("matches by name ignoring prefix and case", () => {
    expect(matchBreezewayTemplate("Draft work order: Install TV mounts", t)?.id).toBe(1);
  });
  it("returns null when nothing matches", () => {
    expect(matchBreezewayTemplate("Draft work order: Meet the internet installer", t)).toBeNull();
  });
});

describe("Help #75 groups", () => {
  it("sorts titles into the requested types", () => {
    expect(workOrderGroup("Draft work order: Install Ring devices")).toBe("Security and access");
    expect(workOrderGroup("Draft work order: Final Inspection")).toBe("Final inspection and photography");
    expect(workOrderGroup("Draft work order: Pre-Work Inspection")).toBe("Inspections and repairs");
    expect(workOrderGroup("Draft work order: Install carbon monoxide detector")).toBe("Safety and maintenance");
    expect(workOrderGroup("Draft work order: Press and hang curtains")).toBe("Installation and staging");
    expect(workOrderGroup("Draft work order: Landscaping")).toBe("Exterior care");
    expect(workOrderGroup("Draft work order: Something new")).toBe("Other work orders");
  });
  it("keeps the fixed group order", () => {
    const g = groupWorkOrders([{ title: "Work order: Lawn care" }, { title: "Work order: Meet the internet installer" }]);
    expect(g.map((x) => x.group)).toEqual(["Internet and Wi-Fi", "Exterior care"]);
  });
});
