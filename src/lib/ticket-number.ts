/**
 * Ticket number shown to people (help ticket #79, Dec 3 2026): the running number,
 * a dash, then the month and year the ticket was made, in Central time.
 * Ticket 5262 made in December 2026 reads 5262-1226. The stored number never changes.
 */
export type TicketNumberSource = {
  ref?: number | string | null;
  created_at?: string | null;
  reported_at?: string | null;
};

const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "2-digit", year: "2-digit" });

export function ticketNumber(t: TicketNumberSource | null | undefined): string {
  if (!t || t.ref == null) return "";
  const when = t.created_at ?? t.reported_at;
  const d = when ? new Date(when) : null;
  if (!d || Number.isNaN(d.getTime())) return String(t.ref);
  const parts = fmt.formatToParts(d);
  const mm = parts.find((p) => p.type === "month")?.value ?? "";
  const yy = parts.find((p) => p.type === "year")?.value ?? "";
  return `${t.ref}-${mm}${yy}`;
}

/** "#5262-1226", or "" when there is no number. */
export function ticketHash(t: TicketNumberSource | null | undefined): string {
  const n = ticketNumber(t);
  return n ? `#${n}` : "";
}
