/** Two-step guest review (Operations spec, Team A Guest review page). Pure rules, no writes. */
export type ReviewSteps = { responded: boolean; noMaintenance: boolean; ticketId: string | null };

export function reviewStepsFrom(answers: unknown, followUpTicketId: string | null | undefined): ReviewSteps {
  const a = answers && typeof answers === 'object' ? (answers as Record<string, unknown>)['two_step'] : null;
  const s = a && typeof a === 'object' ? (a as Record<string, unknown>) : {};
  return { responded: s['responded'] === true, noMaintenance: s['no_maintenance'] === true, ticketId: followUpTicketId ?? null };
}
export function maintenanceHandled(s: ReviewSteps): boolean { return Boolean(s.ticketId) || s.noMaintenance; }
export function reviewDoneCount(s: ReviewSteps): number { return (s.responded ? 1 : 0) + (maintenanceHandled(s) ? 1 : 0); }
export function canCloseReview(s: ReviewSteps): boolean { return s.responded && maintenanceHandled(s); }
export function reviewProgressLabel(s: ReviewSteps, closed: boolean): string { return closed ? 'Closed' : `${reviewDoneCount(s)} of 2 done`; }
/** Description the New ticket form starts with. */
export function reviewTicketDescription(item: string): string {
  const first = item.trim().split('\n')[0]?.trim() ?? '';
  const short = first.length > 120 ? `${first.slice(0, 117)}...` : first;
  return `${short} (from guest review)`;
}
