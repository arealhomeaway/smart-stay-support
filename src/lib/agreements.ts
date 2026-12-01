/** #41: agreement due dates on the project Overview. Reads the existing LOA status and PMA Status. */
import { addBusinessDays } from "./plan-rules";

/** Utilities LOA: signed at least 7 business days before planned closing. */
export function loaSignBy(plannedClosingOn: string | null | undefined): string | null {
  return plannedClosingOn ? addBusinessDays(plannedClosingOn.slice(0, 10), -7) : null;
}

/** PMA: due the day access is confirmed, no later than the next business day. */
export function pmaDueBy(actualAccessOn: string | null | undefined): string | null {
  return actualAccessOn ? addBusinessDays(actualAccessOn.slice(0, 10), 1) : null;
}

export function agreementLate(dueBy: string | null, signed: boolean, today: string): boolean {
  return !signed && dueBy !== null && today > dueBy;
}
