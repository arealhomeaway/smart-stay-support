/** Required after-stay turnover block days, from the OwnerRez block SOP. 0 = none required. */
export function requiredTurnoverBlockDays(nights: number, hasPets: boolean, extending = false): 0 | 1 | 2 {
  if (extending || !Number.isFinite(nights)) return 0;
  if (nights >= 60) return 2;
  if (nights >= 21) return hasPets ? 2 : 1;
  if (nights >= 14 && hasPets) return 1;
  return 0;
}

const PET_WORD = /\b(pets?|dogs?|cats?|pupp(y|ies)|kittens?)\b/i;
const NO_PET = /\bno\s+(pets?|dogs?|cats?)\b/gi;
/** A pet fee or deposit charge, or a pet mentioned in the booking notes ("no pets" does not count). */
export function bookingPetHint(b: { notes?: string | null; charges?: { description?: string | null }[] | null }): boolean {
  if ((b.charges ?? []).some((c) => PET_WORD.test(c?.description ?? ""))) return true;
  return PET_WORD.test((b.notes ?? "").replace(NO_PET, ""));
}

export interface StayRow { id: string; propertyId: string; arrival: string; departure: string | null; pets: number | null; isBlock: boolean; ownerStay: boolean; status: string | null; petHint?: boolean | null }
export type AfterStayState = "needs_block" | "short_block" | "in_place" | "arrival_conflict";
export interface AfterStayItem { bookingId: string; propertyId: string; arrival: string; departure: string; nights: number; hasPets: boolean; requiredDays: number; blockedDays: number; nextArrival: string | null; state: AfterStayState }

const day = (s: string) => Date.parse(`${s.slice(0, 10)}T00:00:00Z`) / 86400000;
const iso = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);
const live = (r: StayRow) => !/cancel/i.test(r.status ?? "");

/** Checkouts between from and to (inclusive) that the SOP says need a turnover block. */
export function afterStayBlocks(rows: StayRow[], from: string, to: string): AfterStayItem[] {
  const out: AfterStayItem[] = [];
  for (const b of rows) {
    if (b.isBlock || b.ownerStay || !b.departure || !live(b)) continue;
    const dep = day(b.departure);
    if (dep < day(from) || dep > day(to)) continue;
    const nights = dep - day(b.arrival);
    const hasPets = (b.pets ?? 0) > 0 || Boolean(b.petHint);
    const requiredDays = requiredTurnoverBlockDays(nights, hasPets);
    if (!requiredDays) continue;
    const home = rows.filter((r) => r.propertyId === b.propertyId && r.id !== b.id && live(r));
    // Count consecutive blocked days starting on checkout day.
    let blockedDays = 0;
    while (home.some((r) => r.isBlock && r.departure && day(r.arrival) <= dep + blockedDays && day(r.departure) > dep + blockedDays)) blockedDays++;
    const next = home.filter((r) => !r.isBlock && day(r.arrival) >= dep).sort((a, c) => day(a.arrival) - day(c.arrival))[0];
    const nextArrival = next ? iso(day(next.arrival)) : null;
    const state: AfterStayState = blockedDays >= requiredDays ? "in_place"
      : next && day(next.arrival) < dep + requiredDays ? "arrival_conflict"
      : blockedDays > 0 ? "short_block" : "needs_block";
    out.push({ bookingId: b.id, propertyId: b.propertyId, arrival: iso(day(b.arrival)), departure: iso(dep), nights, hasPets, requiredDays, blockedDays, nextArrival, state });
  }
  return out.sort((a, c) => a.departure.localeCompare(c.departure));
}
