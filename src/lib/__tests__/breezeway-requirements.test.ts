import { describe, expect, it as test } from "bun:test";
import { responseStructure } from "../breezeway-requirements";

describe("Breezeway response structure probe", () => {
  test("retains field names and types but withholds every primitive value", () => {
    const shape = responseStructure({
      question: "Is the gate code 4921?",
      answer: "4921",
      requirement_id: 12345,
      answered: true,
      guest: null,
    });
    expect(shape).toEqual({
      type: "object",
      fields: {
        question: { type: "string", content: "withheld" },
        answer: { type: "string", content: "withheld" },
        requirement_id: { type: "number" },
        answered: { type: "boolean" },
        guest: { type: "null" },
      },
    });
    expect(JSON.stringify(shape)).not.toContain("4921");
    expect(JSON.stringify(shape)).not.toContain("12345");
  });

  test("reports array sizes and combines item fields without exposing contents", () => {
    const shape = responseStructure([
      { answer: "private guest note", photos: [] },
      {
        answer: "another note",
        photos: [{ url: "https://private.example/photo" }],
        requirement_id: 9876,
      },
    ]);
    expect(shape).toEqual({
      type: "array",
      length: 2,
      item: {
        type: "object",
        fields: {
          answer: { type: "string", content: "withheld" },
          photos: {
            type: "array",
            length: 1,
            item: { type: "object", fields: { url: { type: "string", content: "withheld" } } },
          },
          requirement_id: { type: "number" },
        },
      },
    });
    const serialized = JSON.stringify(shape);
    expect(serialized).not.toContain("private guest note");
    expect(serialized).not.toContain("private.example");
    expect(serialized).not.toContain("9876");
  });

  test("handles empty arrays and limits deeply nested responses", () => {
    expect(responseStructure([])).toEqual({ type: "array", length: 0 });
    expect(
      responseStructure({ a: { b: { c: { d: { e: { f: { g: { h: { i: "secret" } } } } } } } } }),
    ).toEqual({
      type: "object",
      fields: {
        a: {
          type: "object",
          fields: {
            b: {
              type: "object",
              fields: {
                c: {
                  type: "object",
                  fields: {
                    d: {
                      type: "object",
                      fields: {
                        e: {
                          type: "object",
                          fields: {
                            f: {
                              type: "object",
                              fields: {
                                g: {
                                  type: "object",
                                  fields: {
                                    h: { type: "unsupported" },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  });
});
