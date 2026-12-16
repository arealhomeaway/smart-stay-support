/**
 * Ops Fix 3: Team A queue tabs on the Team B page design. Pure and browser safe.
 * Reads existing ticket fields only; clocks, routing and ownership stay as they are.
 */
export const TEAM_A_TABS = ["guest", "touch", "reviews", "other"] as const;
export type TeamATab = (typeof TEAM_A_TABS)[number];
export const TEAM_A_TAB_LABELS: Record<TeamATab, string> = {
  guest: "Guest issues",
  touch: "Guest touch base",
  reviews: "Reviews and surveys",
  other: "Other",
};
/** The Ticket type column, one ticket at a time. */
export const TEAM_A_TYPE_LABELS: Record<TeamATab, string> = {
  guest: "Guest issue",
  touch: "Guest touch base",
  reviews: "Review or survey",
  other: "Other",
};
export const TEAM_A_HINTS: Record<TeamATab, string> = {
  guest: "Guest requests and arrival questions.",
  touch: "Follow-ups from a guest touch base.",
  reviews: "Follow-ups from guest reviews, surveys and ratings.",
  other: "Bookings, owner updates and everything else for Team A.",
};
export function parseTeamATab(v: unknown): TeamATab {
  return (TEAM_A_TABS as readonly unknown[]).includes(v) ? (v as TeamATab) : "guest";
}
export type TeamATicket = {
  id: string;
  category?: string | null;
  work_types?: { name?: string | null } | null;
  guest_feedback_id?: string | null;
  linked_feedback_id?: string | null;
  external_id?: string | null;
};
/**
 * Which Team A tab a ticket sits in. A touch base follow-up is known by the touch base that
 * opened it (its routine's follow-up ticket), never by wording.
 */
export function teamATab(t: TeamATicket, touchBaseTicketIds: ReadonlySet<string> = new Set()): TeamATab {
  const name = (t.work_types?.name ?? "").toLowerCase();
  if (touchBaseTicketIds.has(t.id) || /tone-check/.test(name)) return "touch";
  if (t.guest_feedback_id || t.linked_feedback_id || /^review_followup:/.test(t.external_id ?? "") || /review|survey|rating/.test(name)) return "reviews";
  if (/guest request|arrival information/.test(name)) return "guest";
  if (!name && t.category === "guest") return "guest";
  return "other";
}
/** Where a Team A ticket came from, in plain words. */
export function teamASourceLabel(t: { external_source?: string | null; source_channel?: string | null }): string {
  const s = (t.external_source ?? t.source_channel ?? "").toLowerCase();
  return s === "email" ? "Email" : s === "ownerrez" ? "OwnerRez" : s === "breezeway" ? "Breezeway" : s === "notion" ? "From Notion" : "Manual";
}
