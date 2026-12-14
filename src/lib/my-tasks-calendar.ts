/**
 * My Tasks calendar (help ticket #87): one month of Task due dates and each home's go-live date.
 * Pure; the page passes the already filtered Tasks so the calendar and list always agree.
 */
export type CalendarDay = { date: string; inMonth: boolean };

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** "YYYY-MM" for a calendar date. */
export const monthOf = (date: string) => date.slice(0, 7);

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + by, 1));
  return iso(d).slice(0, 7);
}

/** Whole weeks, Sunday first, covering the month. */
export function monthGrid(month: string): CalendarDay[][] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y!, m! - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  const weeks: CalendarDay[][] = [];
  const cur = new Date(start);
  do {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: iso(cur), inMonth: iso(cur).slice(0, 7) === month });
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    weeks.push(week);
  } while (iso(cur).slice(0, 7) === month);
  return weeks;
}

/** Items grouped by a date key; items without a valid date are left out. */
export function byDay<T>(items: readonly T[], dateOf: (t: T) => string | null | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const t of items) {
    const d = dateOf(t);
    if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) continue;
    const k = d.slice(0, 10);
    out.set(k, [...(out.get(k) ?? []), t]);
  }
  return out;
}

/** A home's go-live date: the committed handoff date, else the target handoff date. */
export function goLiveDate(p: { committed_handoff_on?: string | null; target_handoff_on?: string | null }): string | null {
  return p.committed_handoff_on || p.target_handoff_on || null;
}

/** A drop is a change only onto a different real date. */
export function isReschedule(from: string | null | undefined, to: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(to) && (from ?? "").slice(0, 10) !== to;
}
