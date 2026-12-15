import { liveOperationsTicket } from './operations-queue';
import { isResolveWork, type HomeTicket } from './home-work';
import { currentOwnerId } from './matters';
import { OPEN_STATUSES } from './tickets';
import { ticketTeam } from './team-queue-board';

export const COORDINATOR_HOME_LIMIT = 10;
export function coordinatorTicketWork<T extends HomeTicket>(rows: T[], userId: string) {
  return rows.filter(t => liveOperationsTicket(t) && isResolveWork(t) && OPEN_STATUSES.includes(t.status)
    && currentOwnerId(t) === userId && !(t.handoff_status === 'pending' && t.pending_handoff_to === userId));
}
export function coordinatorTakeTickets<T extends HomeTicket>(rows: T[], team: string | null) {
  if (!team) return [];
  return rows.filter(t => {
    const workType = t.work_types;
    const workTypeRole = workType && 'functional_role_code' in workType && typeof workType.functional_role_code === 'string'
      ? workType.functional_role_code : null;
    return liveOperationsTicket(t) && isResolveWork(t) && OPEN_STATUSES.includes(t.status)
      && !currentOwnerId(t) && ticketTeam({ id: t.id, status: t.status,
        external_source: t.external_source ?? null, functional_role_code: t.functional_role_code ?? workTypeRole }) === team;
  });
}
export function coordinatorDueSort(a: { due: string | null }, b: { due: string | null }) {
  return (a.due ?? '9999').localeCompare(b.due ?? '9999');
}
/** Days late after which an item leaves Home; it stays in the queue under Overdue. */
export const HOME_OVERDUE_DAYS = 7;
const dayMs = 86_400_000;
/**
 * Ops Fix 1: Home My work order. Due today first, then overdue from the last 7 days
 * (most recent first), then upcoming (soonest first), then no date. Items more than
 * 7 days overdue are left out.
 */
export function coordinatorHomeOrder<T extends { due: string | null }>(items: T[], today: string): T[] {
  const t0 = Date.parse(`${today}T00:00:00Z`);
  const late = (d: string) => Math.round((t0 - Date.parse(`${d}T00:00:00Z`)) / dayMs);
  const rank = (d: string | null) => (!d ? 3 : d === today ? 0 : d < today ? 1 : 2);
  return items
    .filter((i) => !i.due || i.due >= today || late(i.due) <= HOME_OVERDUE_DAYS)
    .sort((a, b) => {
      const ra = rank(a.due), rb = rank(b.due);
      if (ra !== rb) return ra - rb;
      if (ra === 1) return b.due!.localeCompare(a.due!);
      return (a.due ?? '').localeCompare(b.due ?? '');
    });
}
