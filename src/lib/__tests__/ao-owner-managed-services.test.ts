import { describe, expect, it } from "bun:test";
import { isRepeatableCard, repeatCloseLabel, repeatSeriesLine } from "@/lib/active-owner-meetings";

describe("owner-managed service cards", () => {
  it("stay open as a repeatable series", () => {
    expect(isRepeatableCard({ meeting_type: null, repeat_rule: "service_manual_close" } as never)).toBe(true);
  });
  it("close only with the owner's stop-service tick", () => {
    expect(repeatCloseLabel("service_manual_close")).toBe("I stopped this service");
  });
  it("count visits and total time", () => {
    expect(repeatSeriesLine([{ minutes: 60 }, { minutes: 30 }, { minutes: 90, superseded: true }], "service_manual_close")).toBe("2 visits logged · 1.5 hrs total");
  });
});
