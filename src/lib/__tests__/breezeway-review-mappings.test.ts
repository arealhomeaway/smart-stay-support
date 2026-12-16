import { describe, expect, it as test } from "bun:test";
import {
  mappingCatalog,
  mappableProfileItems,
  profileChangeFor,
  sameFingerprint,
  type RequirementFingerprint,
} from "../breezeway-review-mappings";

const fingerprint: RequirementFingerprint = {
  templateKey: "name:Clean",
  sectionName: "Kitchen",
  actionText: "Record condition",
  requirementType: "text",
  occurrence: 1,
};

describe("Breezeway checklist mappings", () => {
  test("uses only existing editable Home Profile fields and excludes protected controls", () => {
    const keys = mappableProfileItems().map((row) => row.item.key);
    expect(keys).toContain("bedrooms");
    expect(keys).toContain("grill");
    expect(keys).not.toContain("gate_code");
    expect(keys).not.toContain("wifi_password");
    expect(keys).not.toContain("instant_book");
    expect(keys).not.toContain("yale_live");
    expect(keys).not.toContain("tier");
    expect(mappingCatalog().length).toBeGreaterThan(1);
  });

  test("matches every exact fingerprint part including occurrence", () => {
    expect(sameFingerprint(fingerprint, { ...fingerprint })).toBe(true);
    expect(sameFingerprint(fingerprint, { ...fingerprint, actionText: "Record condition " })).toBe(
      false,
    );
    expect(sameFingerprint(fingerprint, { ...fingerprint, occurrence: 2 })).toBe(false);
  });

  test("converts answers to the existing field type", () => {
    expect(profileChangeFor("bedrooms", "4")).toMatchObject({
      key: "bedrooms",
      target: "column",
      column: "bedrooms",
      value: 4,
    });
    expect(profileChangeFor("pool_heated", "Yes")).toMatchObject({ target: "json", value: true });
    expect(profileChangeFor("tv_locations", "Den, Bedroom")).toMatchObject({
      value: ["Den", "Bedroom"],
    });
    expect(profileChangeFor("furniture_warranty", "2027-01-31")).toMatchObject({
      value: "2027-01-31",
    });
    expect(profileChangeFor("grill", null)).toMatchObject({ value: null });
  });

  test("refuses invalid values and arbitrary fields", () => {
    expect(() => profileChangeFor("bedrooms", "four")).toThrow("needs a number");
    expect(() => profileChangeFor("pool_heated", "Perhaps")).toThrow("needs Yes or No");
    expect(() => profileChangeFor("furniture_warranty", "next week")).toThrow("needs a date");
    expect(() => profileChangeFor("gate_code", "1234")).toThrow("not available");
  });
});
