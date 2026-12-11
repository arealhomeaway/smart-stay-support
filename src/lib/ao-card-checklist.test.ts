import { describe, expect, it } from "bun:test";
import { checklistComplete, isDisplayField, parseOutputFields, safeCardUrl, submissionValues, validateSubmission } from "@/lib/ao-ui";

const fields = parseOutputFields([
  { key: "login", label: "Log in note", type: "callout" },
  { key: "r1", label: "Guide", type: "link", url: "https://www.ownerrez.com/x", note: "Walkthrough" },
  { key: "c1", label: "I logged in", type: "check" },
  { key: "c2", label: "I found my property", type: "check" },
  { key: "app", label: "I installed the app", type: "check", optional: true },
]);

describe("Active Owner card checklist", () => {
  it("keeps link address, note and optional flag", () => {
    expect(fields[1]).toMatchObject({ url: "https://www.ownerrez.com/x", note: "Walkthrough" });
    expect(fields[4]!.optional).toBe(true);
    expect(fields.filter(isDisplayField).map((f) => f.key)).toEqual(["login", "r1"]);
  });
  it("can be finished only when every required item is checked", () => {
    expect(checklistComplete(fields, { c1: true })).toBe(false);
    expect(checklistComplete(fields, { c1: true, c2: true })).toBe(true);
  });
  it("the optional item never blocks finishing", () => {
    expect(checklistComplete(fields, { c1: true, c2: true, app: false })).toBe(true);
  });
  it("display rows are never required or stored", () => {
    expect(validateSubmission(fields, {})).toBeNull();
    expect(Object.keys(submissionValues(fields, {}))).toEqual(["c1", "c2", "app"]);
  });
  it("only https links open", () => {
    expect(safeCardUrl("javascript:alert(1)")).toBeNull();
    expect(safeCardUrl("https://app.ownerrez.com")).toBe("https://app.ownerrez.com");
  });
});
