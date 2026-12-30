import { countsTowardParticipation, type ParticipationPeriod } from "./owner-participation";

/**
 * Cleaning hours beside homeowner hours. Staff only (Program oversight and its
 * downloads); homeowners see cleaning time only in a released final report.
 *
 * Pure and browser-safe. Every person on a clean gets the clean's full time,
 * as the cleaner ledger records it. A cleaning company's shared login repeats
 * the time of the people it sent, so it is never added.
 */

export type HomeCleaning = {
  tracked: boolean;
  /** First day cleaning time was collected for this home. */
  trackedFrom: string | null;
  allMinutes: number;
  /** The one person with the most cleaning time. Never named here. */
  highestMinutes: number;
  /** Finished cleans with at least one named cleaner. */
  cleans: number;
  /** Cleans leadership still has to review. */
  unconfirmedCleans: number;
  /** Cleans where only a company login is recorded, so nobody's time can be added. */
  unnamedCleans: number;
};

export type CleaningLedgerRow = {
  id: string;
  property_id: string | null;
  completion_date: string | null;
  worker_id: string | null;
  breezeway_person_id: number | null;
  breezeway_person_name: string | null;
  breezeway_task_id: number | null;
  attributed_minutes: number | string | null;
  attribution_method: string;
  counted: boolean;
  review_state: string;
  /** From the cleaner directory once leadership has classified the account. */
  account_type: string | null;
};

const COMPANY_METHODS = new Set(["company_only_needs_review", "company_account_not_counted"]);
const UNCONFIRMED_METHODS = new Set([
  "provisional_duration",
  "provisional_cap",
  "invalid_duration_needs_review",
]);

/** "D&A General Services LLC" and "D&A General Services" are the same company. */
export function companyKey(name: string | null | undefined) {
  return (name ?? "")
    .toLowerCase()
    .replace(/\b(llc|inc|co|corp|ltd|company)\b\.?/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

/** Leadership's classification decides; until then, a name on the Vendors company list does. */
export function isCompanyLogin(row: CleaningLedgerRow, companies: ReadonlySet<string>) {
  if (row.account_type) return row.account_type === "company";
  if (COMPANY_METHODS.has(row.attribution_method)) return true;
  const key = companyKey(row.breezeway_person_name);
  return key !== "" && companies.has(key);
}

/** Same rule as the final report: anything still to review is not final. */
function unconfirmed(row: CleaningLedgerRow) {
  return (
    row.review_state === "needs_review" ||
    !row.counted ||
    UNCONFIRMED_METHODS.has(row.attribution_method)
  );
}

export function summarizeCleaning(
  rows: readonly CleaningLedgerRow[],
  companies: ReadonlySet<string>,
  period: ParticipationPeriod,
  tracking: { tracked: boolean; trackedFrom: string | null },
  today?: string,
): HomeCleaning {
  const people = new Map<string, number>();
  const cleans = new Map<string, { named: boolean; unconfirmed: boolean }>();
  for (const row of rows) {
    const date = row.completion_date;
    if (!date || row.review_state === "not_counted") continue;
    if (period.startedOn && date < period.startedOn) continue;
    if (!countsTowardParticipation(date, period, today)) continue;
    const clean = String(row.breezeway_task_id ?? row.id);
    const state = cleans.get(clean) ?? { named: false, unconfirmed: false };
    cleans.set(clean, state);
    if (isCompanyLogin(row, companies)) continue;
    state.named = true;
    state.unconfirmed ||= unconfirmed(row);
    const person = String(row.worker_id ?? row.breezeway_person_id ?? row.breezeway_person_name);
    const minutes = row.counted ? Number(row.attributed_minutes ?? 0) : 0;
    people.set(person, (people.get(person) ?? 0) + minutes);
  }
  const named = [...cleans.values()].filter((c) => c.named);
  return {
    ...tracking,
    allMinutes: [...people.values()].reduce((n, m) => n + m, 0),
    highestMinutes: Math.max(0, ...people.values()),
    cleans: named.length,
    unconfirmedCleans: named.filter((c) => c.unconfirmed).length,
    unnamedCleans: cleans.size - named.length,
  };
}

export const CLEANING_UNAVAILABLE = "Cleaning hours did not load";
export const CLEANING_NOT_TRACKED = "Cleaning hours not tracked";

/** Hours for the screen and files, or null when there is no figure to show. */
export function cleaningFigures(c: HomeCleaning | null | undefined) {
  if (!c?.tracked) return null;
  const hours = (m: number) => Math.round((m / 60) * 100) / 100;
  return { all: hours(c.allMinutes), highest: hours(c.highestMinutes) };
}

/** The one status beside the figures. Unconfirmed time is never shown as settled. */
export function cleaningStatus(c: HomeCleaning | null | undefined) {
  if (!c) return CLEANING_UNAVAILABLE;
  if (!c.tracked) return CLEANING_NOT_TRACKED;
  if (c.unconfirmedCleans > 0 || c.unnamedCleans > 0) return "Not confirmed yet";
  return c.cleans > 0 ? "Confirmed" : "No cleanings yet";
}
