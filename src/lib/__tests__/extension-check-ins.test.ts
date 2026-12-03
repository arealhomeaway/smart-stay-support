import { describe, expect, it } from "bun:test";
import {
  extensionCheckInDueOn,
  extensionDueState,
  extensionGroup,
  extensionUpdateSchema,
  type ExtensionCheckInRow,
} from "../extension-check-ins";

const row = (status: ExtensionCheckInRow["status"]): Pick<ExtensionCheckInRow, "status" | "checkInDueOn"> => ({ status, checkInDueOn: "2026-12-06" });

describe("extension check-in rules", () => {
  it("sets the check-in exactly 14 days before the extension block starts", () => {
    expect(extensionCheckInDueOn("2026-12-20")).toBe("2026-12-06");
  });

  it("marks an untouched hold due on that day and late afterward", () => {
    expect(extensionDueState(row("open"), "2026-12-05")).toBe("upcoming");
    expect(extensionDueState(row("open"), "2026-12-06")).toBe("due");
    expect(extensionDueState(row("open"), "2026-12-07")).toBe("late");
  });

  it("waiting and closed holds leave the to-do list without losing their records", () => {
    expect(extensionDueState(row("waiting"), "2026-12-07")).toBe("waiting");
    expect(extensionDueState(row("closed"), "2026-12-07")).toBe("closed");
    expect(extensionGroup({ ...row("waiting") } as ExtensionCheckInRow)).toBe("waiting");
    expect(extensionGroup({ ...row("closed") } as ExtensionCheckInRow)).toBe("closed");
  });

  it("requires a new departure only for an extension", () => {
    expect(extensionUpdateSchema.safeParse({ blockId: "123", outcome: "extended", note: "" }).success).toBe(false);
    expect(extensionUpdateSchema.safeParse({ blockId: "123", outcome: "extended", note: "", extensionUntil: "2027-01-20" }).success).toBe(true);
    expect(extensionUpdateSchema.safeParse({ blockId: "123", outcome: "contacted", note: "" }).success).toBe(true);
  });

  it("requires a new end date only when the block was shortened", () => {
    expect(extensionUpdateSchema.safeParse({ blockId: "123", outcome: "block_shortened", note: "" }).success).toBe(false);
    expect(extensionUpdateSchema.safeParse({ blockId: "123", outcome: "block_shortened", note: "", blockEndOn: "2026-12-31" }).success).toBe(true);
  });
});
