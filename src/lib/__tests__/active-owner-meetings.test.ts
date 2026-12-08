import { describe, expect, it } from "bun:test";
import { MEETING_TYPE_OPTIONS, isMeetingCard, isWeeklyCheckIn, meetingCardStatus, meetingSeriesLine, meetingSeriesTotals } from "@/lib/active-owner-meetings";

 describe("Active Owner meeting cards", () => {
  it("has exactly the six approved Active Owner meeting types", () => {
    expect(MEETING_TYPE_OPTIONS.map((option) => option.label)).toEqual([
      "Intro meeting", "Co-Host Collaboration", "Post-Handoff", "Pricing", "Weekly check-ins", "MTR Transition",
    ]);
  });

  it("marks only meeting cards Optional without changing other cards", () => {
    expect(meetingCardStatus({ meeting_type: "intro" }, "Open")).toBe("Optional");
    expect(meetingCardStatus({ meeting_type: null }, "Open")).toBe("Open");
    expect(isMeetingCard({ meeting_type: "not_a_meeting" })).toBe(false);
  });

  it("recognizes the weekly meeting pattern separately from other repeat cards", () => {
    expect(isWeeklyCheckIn({ meeting_type: "weekly", repeat_rule: "weekly_manual_close" })).toBe(true);
    expect(isWeeklyCheckIn({ meeting_type: "pricing", repeat_rule: "weekly_manual_close" })).toBe(false);
    expect(isWeeklyCheckIn({ meeting_type: "weekly", repeat_rule: "once" })).toBe(false);
  });

  it("counts current check-ins and their actual time without counting replaced entries", () => {
    const entries = [{ minutes: 30 }, { minutes: 45 }, { minutes: 20, superseded: true }];
    expect(meetingSeriesTotals(entries)).toEqual({ count: 2, minutes: 75 });
    expect(meetingSeriesLine(entries)).toBe("2 check-ins logged · 1.3 hrs total");
    expect(meetingSeriesLine([{ minutes: 30 }])).toBe("1 check-in logged · 0.5 hrs total");
  });
});
