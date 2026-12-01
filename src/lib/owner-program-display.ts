import { businessToday } from "./owner-hours-eligibility";

/**
 * Presentation of the program start. Ticket #38: until the program has started
 * (no start date yet, or a future one) the year-end countdown hides and optional
 * Opportunities cannot be started from the portal.
 */
export function ownerProgramDisplay(startedOn: string | null, today = businessToday()) {
  const futureStart = startedOn && startedOn.slice(0, 10) > today ? startedOn.slice(0, 10) : null;
  const started = Boolean(startedOn) && futureStart === null;
  return { futureStart, showCountdown: started, canStart: started };
}
