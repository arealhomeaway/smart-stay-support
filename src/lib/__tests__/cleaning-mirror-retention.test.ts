import { expect, it } from "bun:test";
import { canPruneWorkOrderMirror } from "../breezeway-workorders";

it("finished cleaning evidence stays in the mirror when it is absent from current work", () => {
  expect(canPruneWorkOrderMirror("housekeeping", true)).toBe(false);
  expect(canPruneWorkOrderMirror("Housekeeping", true)).toBe(false);
});

it("an incomplete refresh never permits absence-based removal", () => {
  expect(canPruneWorkOrderMirror("maintenance", false)).toBe(false);
  expect(canPruneWorkOrderMirror(null, false)).toBe(false);
});

it("complete refreshes retain the existing non-cleaning pruning rule", () => {
  expect(canPruneWorkOrderMirror("maintenance", true)).toBe(true);
  expect(canPruneWorkOrderMirror("inspection", true)).toBe(true);
});