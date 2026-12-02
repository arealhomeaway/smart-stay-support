import { describe, expect, it } from "bun:test";
import { cleanContactMethod, contactMethodLabel } from "../contact-preference";

describe("optional team contact preference", () => {
  it("accepts only Email and Phone, with blank meaning no preference", () => {
    expect(cleanContactMethod("email")).toBe("email");
    expect(cleanContactMethod("phone")).toBe("phone");
    expect(cleanContactMethod("")).toBeNull();
    expect(cleanContactMethod(null)).toBeNull();
    expect(() => cleanContactMethod("text")).toThrow("Choose Email or Phone.");
  });

  it("shows the approved words", () => {
    expect(contactMethodLabel("email")).toBe("Email");
    expect(contactMethodLabel("phone")).toBe("Phone");
    expect(contactMethodLabel(null)).toBeNull();
  });
});
