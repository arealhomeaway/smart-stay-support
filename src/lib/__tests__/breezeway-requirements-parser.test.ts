import { describe, expect, it as test } from "bun:test";
import {
  ownerSafeAnswer,
  parseCompletedRequirements,
  reportEligiblePhotoUrls,
} from "../breezeway-requirements";

const item = {
  action: "Record the condition",
  section_name: "Kitchen",
  type_requirement: "text",
  home_element_name: null,
  note: null,
  response: "Ready",
  photo_required: false,
  photos: [],
};

describe("completed Breezeway checklist parsing", () => {
  test("uses exact wording and occurrence because the provider supplies no requirement ID", () => {
    const parsed = parseCompletedRequirements([item, item], {}, "name:Departure clean");
    expect(parsed).toHaveLength(2);
    expect(parsed.map((answer) => answer.occurrence)).toEqual([1, 2]);
    expect(parsed[0]?.externalRequirementId).toBeNull();
    expect(parsed[0]?.actionText).toBe("Record the condition");
  });

  test("distinguishes an absent answer and note from empty text", () => {
    const [absent, empty] = parseCompletedRequirements(
      [
        { ...item, response: null, note: null },
        { ...item, response: "", note: "" },
      ],
      {},
      "name:Departure clean",
    );
    expect(absent).toMatchObject({
      responsePresent: false,
      responseText: null,
      notePresent: false,
      noteText: null,
    });
    expect(empty).toMatchObject({
      responsePresent: true,
      responseText: "",
      notePresent: true,
      noteText: "",
    });
  });

  test("allows only matching task-report photos for owner selection", () => {
    const url = "https://media.example/photo.jpg";
    const task = {
      photos: [
        { url, include_in_task_report: true },
        { url: "https://media.example/private.jpg", include_in_task_report: false },
      ],
    };
    expect([...reportEligiblePhotoUrls(task)]).toEqual([url]);
    const [answer] = parseCompletedRequirements(
      [{ ...item, photos: [url, "https://media.example/private.jpg"] }],
      task,
      "name:Clean",
    );
    expect(answer?.photos.map((photo) => photo.reportEligible)).toEqual([true, false]);
  });

  test("rejects non-HTTPS photo links before capture", () => {
    expect(() =>
      parseCompletedRequirements(
        [{ ...item, photos: ["http://media.example/photo.jpg"] }],
        {},
        "name:Clean",
      ),
    ).toThrow("invalid photo link");
    expect(() =>
      parseCompletedRequirements([{ ...item, photos: ["javascript:alert(1)"] }], {}, "name:Clean"),
    ).toThrow("invalid photo link");
    expect([
      ...reportEligiblePhotoUrls({
        photos: [{ url: "http://media.example/photo.jpg", include_in_task_report: true }],
      }),
    ]).toEqual([]);
  });

  test("rejects malformed items instead of silently dropping them", () => {
    expect(() => parseCompletedRequirements([{ ...item, response: 42 }], {}, "name:Clean")).toThrow(
      "unexpected answer",
    );
    expect(() => parseCompletedRequirements([{ ...item, photos: null }], {}, "name:Clean")).toThrow(
      "photo list",
    );
  });

  test("owner answers fail closed on private, contact, payment and access text", () => {
    expect(ownerSafeAnswer("All counters are clean and ready.")).toBe(
      "All counters are clean and ready.",
    );
    expect(ownerSafeAnswer("Call 405 555 1212")).toBeNull();
    expect(ownerSafeAnswer("Guest noted this on booking 42")).toBeNull();
    expect(ownerSafeAnswer("The gate code is 4921")).toBeNull();
    expect(ownerSafeAnswer("Cost $45")).toBeNull();
    expect(ownerSafeAnswer("https://private.example/photo")).toBeNull();
  });
});
