import { bookingPetHint } from "./after-stay-block";
/**
 * Arrival check queue and Arrival readiness (Build 12; Emily, Nov 10; register BN4, BN10;
 * spec docs/specs/arrival-check.md). Pure and browser-safe: words, times, the Team Queue
 * due line, the Databases list rules and the rows the hourly sync hands to the database.
 * Every decision (who gets a check, the deadline, the result, the alert) is made once, in the
 * database (migration 0325, docs/pending/arrival-check).
 */

export const ARRIVAL_EXTERNAL_PREFIX = "arrival:";
export const ARRIVAL_ISSUE_PREFIX = "arrival-issue:";

export function isArrivalCheckTicket(t: { external_source?: string | null; external_id?: string | null } | null | undefined) {
  return (t?.external_source ?? "").toLowerCase() === "ownerrez" && (t?.external_id ?? "").startsWith(ARRIVAL_EXTERNAL_PREFIX);
}

/** A test arrival check ticket (made from Integrations, never counted). */
export function isArrivalTestTicket(t: { is_demo?: boolean | null; external_source?: string | null; external_id?: string | null } | null | undefined) {
  return Boolean(t?.is_demo) && isArrivalCheckTicket(t) && (t?.external_id ?? "").startsWith(`${ARRIVAL_EXTERNAL_PREFIX}test-`);
}

/**
 * Every arrival time is shown in Central time (spec item 2), worked out from the instant the
 * database computed in the home's own zone. The zone argument is kept for callers but not used.
 */
export function arrivalTime(iso: string | null | undefined, _tz?: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** Team Queue and Home: the due time (Central), red inside the last 30 minutes before the deadline. */
export function arrivalDueLine(deadlineIso: string | null | undefined, tz: string | null | undefined, now: Date | number = Date.now()) {
  if (!deadlineIso) return { text: "", urgent: false };
  const t = typeof now === "number" ? now : now.getTime();
  const urgent = t >= new Date(deadlineIso).getTime() - 30 * 60_000;
  return { text: `Due ${arrivalTime(deadlineIso, tz)}`, urgent };
}

export type ArrivalResult = "on_time" | "late" | "missed";
export const ARRIVAL_RESULT_LABEL: Record<ArrivalResult | "open" | "cancelled", string> = {
  on_time: "On time",
  late: "Late",
  missed: "Missed",
  open: "Not done yet",
  cancelled: "Cancelled",
};

export const ARRIVAL_COPY = {
  panelTitle: "Arrival check",
  guestArrives: "Guest arrives",
  checkBy: "Check by",
  guests: (n: number | null | undefined) => (n ? `${n} ${n === 1 ? "guest" : "guests"}` : "Guests not given"),
  pets: (n: number | null | undefined) => (n ? `${n} ${n === 1 ? "pet" : "pets"}` : "No pets"),
  ownerStay: "Owner stay",
  lateBooking: "Booked less than 2 hours before check in",
  test: "Test",
  stepLock: "Smart lock",
  lockQuestion: "Does the lock show connected?",
  lockYes: "Connected",
  lockNo: "Not connected",
  lockNote: "What is wrong with the lock",
  lockBrand: (b: string) => `Lock: ${b}`,
  lockUnknown: "Lock brand not on the home record",
  stepWorkOrders: "Open maintenance work orders reviewed",
  noWorkOrders: "No open Breezeway work orders for this home.",
  reviewed: "I reviewed the open work orders",
  stepOutcome: "The home",
  ready: "Ready for the guest",
  issue: "Issue found",
  issueText: "What is the issue",
  backupPlan: "The safe backup plan",
  save: "Complete check",
  saving: "Saving",
  saved: "Arrival check saved.",
  done: (who: string, when: string) => `Done by ${who} at ${when}`,
  issueTicket: "Open the issue ticket",
  readOnly: "View only.",
  homePage: "Open the home",
} as const;

/** What the hourly OwnerRez sync hands to the database: guest first name only, nothing else private. */
export type SyncBooking = {
  id: number | string;
  property_id?: number | string;
  arrival?: string;
  departure?: string;
  check_in?: string | null;
  status?: string | null;
  type?: string | null;
  is_block?: boolean | null;
  title?: string | null;
  guest_id?: number | string | null;
  guest_name?: string | null;
  guest?: { id?: number | string | null; first_name?: string | null } | null;
  adults?: number | null;
  children?: number | null;
  infants?: number | null;
  pets?: number | null;
  booked_utc?: string | null;
  created_utc?: string | null;
  notes?: string | null;
  charges?: { description?: string | null }[] | null;
};

export function arrivalIngestRow(b: SyncBooking) {
  const first = b.guest?.first_name?.trim() || (b.guest_name ?? "").trim().split(/\s+/)[0] || null;
  return {
    id: String(b.id),
    property_id: b.property_id === undefined || b.property_id === null ? null : String(b.property_id),
    arrival: b.arrival ? b.arrival.slice(0, 10) : null,
    departure: b.departure ? b.departure.slice(0, 10) : null,
    check_in: b.check_in ?? null,
    status: b.status ?? null,
    type: b.type ?? null,
    is_block: Boolean(b.is_block),
    title: b.title ?? null,
    guest_id: b.guest_id ?? b.guest?.id ?? null,
    guest: first ? { first_name: first } : null,
    adults: b.adults ?? null,
    children: b.children ?? null,
    infants: b.infants ?? null,
    pets: b.pets ?? null,
    booked_utc: b.booked_utc ?? null,
    created_utc: b.created_utc ?? null,
    pet_hint: bookingPetHint(b),
  };
}

/** Databases, Arrival readiness: one row per check. */
export type ArrivalRow = {
  id: string;
  home_label: string;
  property_id: string | null;
  arrival_on: string;
  check_in_at: string;
  deadline_at: string;
  time_zone: string;
  team: string;
  status: "open" | "complete" | "cancelled";
  result: ArrivalResult | null;
  outcome: "ready" | "issue" | null;
  issue_text: string | null;
  backup_plan: string | null;
  completed_by: string | null;
  completed_at: string | null;
  ticket_id: string | null;
  late_booking: boolean;
  is_test: boolean;
  cleared_at: string | null;
};

export function arrivalResultLabel(r: Pick<ArrivalRow, "status" | "result">): string {
  if (r.status === "cancelled") return ARRIVAL_RESULT_LABEL.cancelled;
  return r.result ? ARRIVAL_RESULT_LABEL[r.result] : ARRIVAL_RESULT_LABEL.open;
}

export type ArrivalFilter = {
  term?: string | null;
  from?: string | null; // YYYY-MM-DD, arrival date
  to?: string | null;
  home?: string | null; // property id
  person?: string | null; // completed_by
  result?: "on_time" | "late" | "missed" | "open" | "cancelled" | null;
  team?: string | null;
};

export function filterArrivalRows(rows: ArrivalRow[], f: ArrivalFilter): ArrivalRow[] {
  return rows.filter((r) => {
    if (r.is_test && r.cleared_at) return false;
    const term = (f.term ?? "").trim().toLowerCase();
    if (term && !`${r.home_label} ${r.issue_text ?? ""} ${r.backup_plan ?? ""}`.toLowerCase().includes(term)) return false;
    if (f.from && r.arrival_on < f.from) return false;
    if (f.to && r.arrival_on > f.to) return false;
    if (f.home && r.property_id !== f.home) return false;
    if (f.person && r.completed_by !== f.person) return false;
    if (f.team && r.team !== f.team) return false;
    if (f.result) {
      if (f.result === "cancelled") return r.status === "cancelled";
      if (f.result === "open") return r.status === "open" && !r.result;
      return r.result === f.result && r.status !== "cancelled";
    }
    return true;
  });
}

/**
 * Totals of what is shown: checks, on time (count and share), late, missed, issues flagged.
 * Cancelled reservations, late bookings and test checks never count.
 */
export function arrivalTotals(rows: ArrivalRow[]) {
  const counted = rows.filter((r) => r.status !== "cancelled" && !r.late_booking && !r.is_test);
  const onTime = counted.filter((r) => r.result === "on_time").length;
  const late = counted.filter((r) => r.result === "late").length;
  const missed = counted.filter((r) => r.result === "missed").length;
  const decided = onTime + late + missed;
  return {
    arrivals: counted.length,
    onTime,
    onTimeShare: decided ? Math.round((onTime / decided) * 1000) / 10 : null,
    late,
    missed,
    issues: counted.filter((r) => r.outcome === "issue").length,
  };
}

// Four saved arrival steps from the approved Operations rebuild.
export const ARRIVAL_STEPS = ["clean", "lock", "work_orders", "details"] as const;
export type ArrivalStep = (typeof ARRIVAL_STEPS)[number];

/** Progress from the four canonical saved answers. */
export function arrivalProgress(steps: Record<string, unknown> | null | undefined): { done: number; label: string } {
  const done = ARRIVAL_STEPS.filter((s) => steps?.[s] === true).length;
  return { done, label: `${done} of ${ARRIVAL_STEPS.length} done` };
}

/** Booked on the arrival date (Central). */
export function isSameDayBooking(bookedAt: string | null | undefined, arrivalOn: string): boolean {
  if (!bookedAt) return false;
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(bookedAt));
  return d === arrivalOn.slice(0, 10);
}

export type MirrorOrder = {
  breezeway_task_id: number;
  name: string | null;
  department: string | null;
  status: string | null;
  stage: string | null;
  breezeway_created_at: string | null;
  finished_at: string | null;
  scheduled_date: string | null;
  report_url: string | null;
};

const finished = (o: MirrorOrder) => {
  const st = (o.stage ?? "").toLowerCase();
  const n = (o.status ?? "").toLowerCase();
  return st === "finished" || ["finished", "approved", "closed", "deleted"].includes(n);
};
const dept = (o: MirrorOrder) => (o.department ?? "").toLowerCase();
const isCleaning = (o: MirrorOrder) => dept(o) === "housekeeping" || dept(o) === "cleaning" || /clean/i.test(o.name ?? "") && dept(o) !== "maintenance";
const isInspection = (o: MirrorOrder) => dept(o) === "inspection" || /inspection/i.test(o.name ?? "");

/** The home's most recent cleaning work order, its done and approved state. */
export function lastClean(orders: MirrorOrder[], arrivalOn?: string | null): { order: MirrorOrder; done: boolean; approved: boolean } | null {
  // The clean before this arrival, never a future turnover already scheduled for a later stay.
  const day = arrivalOn ? arrivalOn.slice(0, 10) : null;
  const cleans = orders.filter(isCleaning).filter(o => !day || (o.scheduled_date ?? o.breezeway_created_at ?? "").slice(0, 10) <= day).sort((a, b) =>
    (b.scheduled_date ?? b.breezeway_created_at ?? "").localeCompare(a.scheduled_date ?? a.breezeway_created_at ?? ""));
  const o = cleans[0];
  if (!o) return null;
  return { order: o, done: finished(o), approved: (o.status ?? "").toLowerCase() === "approved" };
}

/** Ops Fix 2: recurring service work orders hidden from step 3 until the Admin tools list says otherwise. */
export const ARRIVAL_HIDDEN_NAMES_KEY = "arrival_hidden_work_order_names";
export const DEFAULT_ARRIVAL_HIDDEN_NAMES = ["Trash Valet", "Lawn", "Pest Control"];
export function parseArrivalHiddenNames(value: unknown): string[] {
  const names = (value as { names?: unknown } | null)?.names;
  if (!Array.isArray(names)) return DEFAULT_ARRIVAL_HIDDEN_NAMES;
  return [...new Set(names.flatMap(n => typeof n === "string" && n.trim() ? [n.trim().slice(0, 80)] : []))];
}

/**
 * Maintenance work orders made in the last 30 days and not finished, plus what was left out.
 * Ops Fix 2: recurring service work (a hidden name with a scheduled date) and work scheduled
 * after the check-in date are left out.
 */
export function openMaintenance(orders: MirrorOrder[], now = new Date(), opts: { arrivalOn?: string | null; hiddenNames?: string[] } = {}) {
  const cutoff = now.getTime() - 30 * 86_400_000;
  const day = opts.arrivalOn ? opts.arrivalOn.slice(0, 10) : null;
  const hidden = (opts.hiddenNames ?? DEFAULT_ARRIVAL_HIDDEN_NAMES).map(n => n.toLowerCase()).filter(Boolean);
  const shown: MirrorOrder[] = [];
  let cleanOrInspection = 0;
  let older = 0;
  let recurring = 0;
  let later = 0;
  for (const o of orders) {
    if (finished(o)) continue;
    if (isCleaning(o) || isInspection(o)) { cleanOrInspection++; continue; }
    if (dept(o) !== "maintenance") { cleanOrInspection++; continue; }
    const scheduled = o.scheduled_date ? o.scheduled_date.slice(0, 10) : null;
    const name = (o.name ?? "").toLowerCase();
    if (scheduled && hidden.some(h => name.includes(h))) { recurring++; continue; }
    if (scheduled && day && scheduled > day) { later++; continue; }
    const at = o.breezeway_created_at ? Date.parse(o.breezeway_created_at) : NaN;
    if (!Number.isFinite(at) || at < cutoff) { older++; continue; }
    shown.push(o);
  }
  const parts: string[] = [];
  if (cleanOrInspection) parts.push(`${cleanOrInspection} cleaning or inspection work order${cleanOrInspection === 1 ? "" : "s"}`);
  if (recurring) parts.push(`${recurring} recurring service work order${recurring === 1 ? "" : "s"}`);
  if (later) parts.push(`${later} scheduled after check-in`);
  if (older) parts.push(`${older} maintenance report${older === 1 ? "" : "s"} older than 30 days`);
  return { shown, leftOut: parts.length ? `Not shown: ${parts.join(", ")}.` : null };
}

/** Ops Fix 2: time left until an arrival check is due, in plain words. */
export function arrivalDueIn(deadlineIso: string | null | undefined, now: Date = new Date()): { text: string; late: boolean } {
  const at = deadlineIso ? Date.parse(deadlineIso) : NaN;
  if (!Number.isFinite(at)) return { text: "", late: false };
  const mins = Math.round((at - now.getTime()) / 60_000);
  const span = (m: number) => m < 60 ? `${m} minute${m === 1 ? "" : "s"}` : m < 48 * 60 ? `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? "" : "s"}` : `${Math.round(m / 1440)} days`;
  if (mins <= 0) return { text: mins === 0 ? "Due now" : `Late by ${span(-mins)}`, late: true };
  return { text: `Due in ${span(mins)}`, late: false };
}

/** Ops Fix 2: the green line a closed arrival check shows on its row. */
export function arrivalDoneLabel(result: string | null | undefined): string {
  return result === "on_time" ? "Done, on time" : result === "late" || result === "missed" ? "Done, late" : "Done";
}

/** Ops Fix 2: Today (earliest check-in first), Coming up (next 3 days), Done today. Past days never show. */
export function arrivalSections<T extends { arrival_on: string; check_in_at: string; status: string }>(rows: T[], now: Date = new Date()) {
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const today = ymd(now);
  const last = ymd(new Date(now.getTime() + 3 * 86_400_000));
  const byTime = (a: T, b: T) => a.check_in_at.localeCompare(b.check_in_at);
  const open = rows.filter(r => r.status === "open");
  return {
    today: open.filter(r => r.arrival_on.slice(0, 10) === today).sort(byTime),
    upcoming: open.filter(r => r.arrival_on.slice(0, 10) > today && r.arrival_on.slice(0, 10) <= last).sort(byTime),
    done: rows.filter(r => r.status === "complete" && r.arrival_on.slice(0, 10) === today).sort(byTime),
  };
}

/** Relative check-in and booking labels, always Central time. */
export function arrivalDateTime(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "Not recorded";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "Not recorded";
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const today = day(now);
  const tomorrow = day(new Date(now.getTime() + 86_400_000));
  const label = day(date) === today ? "Today" : day(date) === tomorrow ? "Tomorrow" : new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }).format(date);
  return `${label} ${arrivalTime(iso)}`;
}

export function arrivalBookedLine(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "Booking time not recorded";
  const label = arrivalDateTime(iso, now);
  return label.startsWith("Today") ? `Booked today${label.slice(5)}` : `Booked ${new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }).format(new Date(iso))}`;
}

/** Work-order confirmation identity is never inferred from a reused task name. */
export function arrivalGuestInformedKey(ticketId: string, taskId: number): string {
  return `arrival-guest-informed:${ticketId}:${taskId}`;
}
