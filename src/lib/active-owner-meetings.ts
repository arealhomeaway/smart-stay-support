/** Meeting-card presentation and library choices. Card content and timing stay in the Active Owner library. */
export const MEETING_TYPE_OPTIONS = [
  { value: "intro", label: "Intro meeting" },
  { value: "co_host_collaboration", label: "Co-Host Collaboration" },
  { value: "post_handoff", label: "Post-Handoff" },
  { value: "pricing", label: "Pricing" },
  { value: "weekly", label: "Weekly check-ins" },
  { value: "mtr_transition", label: "MTR Transition" },
] as const;

export type MeetingType = (typeof MEETING_TYPE_OPTIONS)[number]["value"];
export type MeetingCard = { meeting_type?: string | null; repeat_rule?: string | null };

export function isMeetingCard(card: MeetingCard): boolean {
  return MEETING_TYPE_OPTIONS.some((option) => option.value === card.meeting_type);
}

export function isWeeklyCheckIn(card: MeetingCard): boolean {
  return card.meeting_type === "weekly" && card.repeat_rule === "weekly_manual_close";
}

export function meetingCardStatus(card: MeetingCard, fallback: string): string {
  return isMeetingCard(card) ? "Optional" : fallback;
}

export function meetingSeriesTotals(entries: { minutes: number; superseded?: boolean }[]): { count: number; minutes: number } {
  const current = entries.filter((entry) => !entry.superseded);
  return { count: current.length, minutes: current.reduce((total, entry) => total + (Number(entry.minutes) || 0), 0) };
}

export function meetingSeriesLine(entries: { minutes: number; superseded?: boolean }[]): string {
  const total = meetingSeriesTotals(entries);
  const hours = Math.round((total.minutes / 60) * 10) / 10;
  return `${total.count} ${total.count === 1 ? "check-in" : "check-ins"} logged · ${hours} hrs total`;
}
