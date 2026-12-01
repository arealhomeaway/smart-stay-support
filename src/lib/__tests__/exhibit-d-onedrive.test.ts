import { describe, expect, it } from "bun:test";
import { matrixReminder } from "../exhibit-d";
import { kindSettings, oneDriveFolderParts } from "../onboarding-task-kinds";

describe("Exhibit D (#45)", () => {
  it("fee reminder shows only for Option 2", () => {
    expect(matrixReminder("2")).toMatch(/\$49/);
    expect(matrixReminder("1")).toBeNull();
    expect(matrixReminder("3")).toBeNull();
    expect(matrixReminder(null)).toBeNull();
  });
  it("keeps only known utility roles", () => {
    expect(kindSettings({ utilityRole: "utility_setup" }).utilityRole).toBe("utility_setup");
    expect(kindSettings({ utilityRole: "anything" }).utilityRole ?? null).toBeNull();
  });
});

describe("OneDrive folder (#34)", () => {
  it("splits a folder path", () => {
    expect(oneDriveFolderParts("New House Setup Documents / Window Covering Details")).toEqual(["New House Setup Documents", "Window Covering Details"]);
  });
  it("refuses unsafe paths", () => {
    expect(oneDriveFolderParts("../secret")).toBeNull();
    expect(oneDriveFolderParts("a:b")).toBeNull();
    expect(oneDriveFolderParts("  ")).toBeNull();
  });
  it("saves a clean path", () => {
    expect(kindSettings({ oneDriveFolder: " A /B " }).oneDriveFolder).toBe("A / B");
  });
});
