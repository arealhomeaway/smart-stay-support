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

export const REPEAT_RULES = ["weekly_manual_close", "monthly_manual_close", "stay_manual_close", "service_manual_close"] as const;
export type RepeatRule = (typeof REPEAT_RULES)[number];

export function isWeeklyCheckIn(card: MeetingCard): boolean {
  return card.meeting_type === "weekly" && card.repeat_rule === "weekly_manual_close";
}

export function isRepeatableCard(card: MeetingCard): card is MeetingCard & { repeat_rule: RepeatRule } {
  return REPEAT_RULES.includes(card.repeat_rule as RepeatRule);
}

export function meetingCardStatus(card: MeetingCard, fallback: string): string {
  return isMeetingCard(card) ? "Optional" : fallback;
}

export function meetingSeriesTotals(entries: { minutes: number; superseded?: boolean }[]): { count: number; minutes: number } {
  const current = entries.filter((entry) => !entry.superseded);
  return { count: current.length, minutes: current.reduce((total, entry) => total + (Number(entry.minutes) || 0), 0) };
}

export function repeatEntryName(rule: string | null | undefined): { singular: string; plural: string } {
  if (rule === "weekly_manual_close") return { singular: "check-in", plural: "check-ins" };
  if (rule === "stay_manual_close") return { singular: "stay review", plural: "stay reviews" };
  if (rule === "service_manual_close") return { singular: "visit", plural: "visits" };
  return { singular: "review", plural: "reviews" };
}

export function repeatSeriesLine(entries: { minutes: number; superseded?: boolean }[], rule: string | null | undefined): string {
  const total = meetingSeriesTotals(entries);
  const name = repeatEntryName(rule);
  const hours = Math.round((total.minutes / 60) * 10) / 10;
  return `${total.count} ${total.count === 1 ? name.singular : name.plural} logged · ${hours} hrs total`;
}

export function meetingSeriesLine(entries: { minutes: number; superseded?: boolean }[]): string {
  return repeatSeriesLine(entries, "weekly_manual_close");
}

export function repeatCloseLabel(rule: string | null | undefined): string {
  if (rule === "weekly_manual_close") return "This was our last check-in";
  if (rule === "stay_manual_close") return "This was my last after-stay review";
  if (rule === "service_manual_close") return "I stopped this service";
  return "This was my last monthly review";
}

export function repeatGuidance(rule: string | null | undefined): string {
  if (rule === "weekly_manual_close") return "Log each check-in here. This card stays open until you or the team closes the series.";
  if (rule === "stay_manual_close") return "Log each stay separately. This card stays open until you or the team closes the series.";
  if (rule === "service_manual_close") return "Log your setup, then each visit. This card stays open until you or the team closes it.";
  return "Log each month separately. This card stays open until you or the team closes the series.";
}

export type OwnerCardSourceOption = { key: string; label: string; date: string };

export function repeatSourceField(cardCode: string | null | undefined): "sourceMonth" | "sourceStay" | null {
  if (cardCode === "N10" || cardCode === "A66") return "sourceMonth";
  if (cardCode === "A14") return "sourceStay";
  return null;
}

export function repeatSourceLabel(cardCode: string | null | undefined): string {
  return cardCode === "A14" ? "Stay" : "Review month";
}

/** Recent months for a new pricing review; actual work may be backdated. */
export function recentReviewMonths(today: string): OwnerCardSourceOption[] {
  const [year, month] = today.slice(0, 10).split("-").map(Number);
  if (!year || !month) return [];
  const out: OwnerCardSourceOption[] = [];
  for (let offset = 0; offset < 24; offset += 1) {
    const date = new Date(Date.UTC(year, month - 1 - offset, 1));
    const key = date.toISOString().slice(0, 7);
    out.push({ key, label: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(date), date: `${key}-01` });
  }
  return out;
}
