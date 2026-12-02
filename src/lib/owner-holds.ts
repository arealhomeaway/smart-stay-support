/** Optional owner holds (Help Ticket #36). Pure display helpers; the rule lives in DB private.owner_holds_for. */
export type OwnerHold = { taskId: string; touchpointTaskId: string; touchpointTitle: string; exceptionReason: string | null };

/** One line per held Task, e.g. "Waiting on owner: Mood board approval". Null when nothing holds it or an exception is recorded. */
export function ownerHoldLabel(holds: OwnerHold[], taskId: string): string | null {
  const mine = holds.filter((h) => h.taskId === taskId);
  if (!mine.length || mine.some((h) => (h.exceptionReason ?? "").trim())) return null;
  const titles = [...new Set(mine.map((h) => h.touchpointTitle))];
  return `Waiting on owner: ${titles.join(", ")}`;
}

/** Only owner touchpoints may hold steps; plain steps never block. */
export function isOwnerTouchpoint(step: { owner_dependency?: string | null; requires_owner_approval?: boolean | null; opportunity?: unknown }): boolean {
  return Boolean(step.owner_dependency) || step.requires_owner_approval === true || (step.opportunity !== null && step.opportunity !== undefined);
}
