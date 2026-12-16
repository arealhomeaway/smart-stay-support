/** One display population for Operations Home, Team B and Oversight. No writes or clocks. */
import { currentOwnerId } from './matters';
import { isResolveWork, type HomeTicket } from './home-work';
import { isOldBacklog, type OpsRecord } from './ops-simplification';
import { isArrivalCheckTicket } from './arrival-check';
import { ticketTeam } from './team-queue-board';
import { inDueFilter, teamBTab, rollUpReported, dueDateOf, type TeamBDue, type TeamBTab, type TeamBReviewItem } from './team-b-view';
import { isEmailTestTicket } from './email-intake';
import type { TeamATab } from './team-a-view';

/** A tab on either team's queue page (Ops Fix 3: one page design for both). */
export type QueueTab = TeamBTab | TeamATab;
const TEAM_B_VIEW_TABS: readonly QueueTab[] = ['maintenance','reported','cleaning','inspection','lawn','old'];
import { OPEN_STATUSES } from './tickets';

export type OperationsTicket = HomeTicket & OpsRecord & {
  property_id?: string | null; is_demo?: boolean; archived_at?: string | null;
  source_channel?: string | null; maintenance_category?: string | null; category?: string | null;
  work_types?: { name?: string | null; functional_role_code?: string | null } | null;
};
/**
 * Ops Fix 1: the one definition of "open" for Home, Team A, Team B, Oversight and their counts.
 * Not closed, not archived, not old backlog, not an arrival check (Routine Work owns those, and
 * Not recorded ones are closed). Expired Direct Bookings and Old backlog reviews are not tickets.
 */
export function isOpenWork(t: OperationsTicket, opts: { demo?: boolean } = {}): boolean {
  const row = opts.demo ? { ...t, is_demo: false } : t;
  return liveOperationsTicket(row) && OPEN_STATUSES.includes(t.status) && !isArrivalCheckTicket(t as never);
}
/** The one open-ticket population behind Home, both Queues and Oversight. */
export function openOperationsTickets<T extends OperationsTicket>(rows: T[], opts: { demo?: boolean } = {}): T[] {
  return rows.filter(t => isOpenWork(t, opts));
}
export function liveOperationsTicket(t: OperationsTicket): boolean {
  return !t.is_demo && !t.archived_at && !t.ops_archived_at && !isOldBacklog(t) && isResolveWork(t)
    && t.properties?.lifecycle_status !== 'onboarding' && !isEmailTestTicket(t as never);
}
export function operationsTicketTeam(t: OperationsTicket, ownerTeam: string | null = null): string | null {
  if (isArrivalCheckTicket(t)) return 'guest_experience';
  const functional_role_code = t.functional_role_code ?? t.work_types?.functional_role_code;
  if (functional_role_code || t.external_source === 'breezeway') {
    return ticketTeam({ id: t.id, status: t.status, external_source: t.external_source ?? null, functional_role_code: functional_role_code ?? null });
  }
  return ownerTeam;
}
export type OperationsQueueRow = {
  id: string; recordId: string; source: 'ticket' | 'routine' | 'departure'; title: string;
  property: string; property_id: string | null; priority: string; status: string; tab: QueueTab;
  owner: string | null; due_on: string | null; due_at: string | null; due_locked: boolean;
  reported_at: string | null; sourceLabel: string; ticket?: OperationsTicket;
  rollup?: OperationsQueueRow[];
};
export function operationsTicketRow(t: OperationsTicket, property: string, as?: { tab: QueueTab; sourceLabel: string }): OperationsQueueRow {
  const tab = as?.tab ?? teamBTab(t);
  return { id: `ticket:${t.id}`, recordId: t.id, source: 'ticket', title: t.title || t.description || 'Ticket',
    property, property_id: t.property_id ?? null, priority: t.priority, status: t.status, tab,
    owner: currentOwnerId(t), due_on: dueDateOf(t), due_at: t.due_at ?? null, due_locked: Boolean(t.due_locked),
    reported_at: t.reported_at ?? t.created_at ?? null,
    sourceLabel: as?.sourceLabel ?? (t.external_source === 'breezeway' ? 'Breezeway reported issue' : t.source_channel === 'breezeway' ? 'Breezeway' : 'Manual'), ticket: t };
}
export function operationsReviewRow(r: TeamBReviewItem): OperationsQueueRow {
  return { id: `${r.source}:${r.id}`, recordId: r.id, source: r.source, title: r.title, property: r.property,
    property_id: r.property_id ?? null, priority: r.tab === 'lawn' || r.tab === 'old' ? 'p3' : 'p2', status: r.status,
    tab: r.tab, owner: r.owner ?? null, due_on: r.due_on, due_at: r.due_at ?? null,
    due_locked: r.tab === 'cleaning', reported_at: r.created_at ?? null, sourceLabel: 'Breezeway' };
}
/** Counts and rows are made from this same filtered, rolled-up population. */
export function operationsQueueView(rows: OperationsQueueRow[], tab: QueueTab, due: TeamBDue, now: Date, tabs: readonly QueueTab[] = TEAM_B_VIEW_TABS) {
  // Ops Fix 1: Old backlog ignores the Due filter (all open old items) and is never counted.
  const filtered = rows.filter(r => r.tab === 'old' ? r.status !== 'closed' : inDueFilter(r, due, now));
  const byTab = Object.fromEntries(tabs.map(k => {
    const population = filtered.filter(r => r.tab === k);
    const grouped = k === 'reported'
      ? [...rollUpReported(population.filter(row => row.source === 'ticket')), ...population.filter(row => row.source !== 'ticket')]
      : population;
    return [k, grouped];
  })) as Record<QueueTab, OperationsQueueRow[]>;
  const visible = [...(byTab[tab] ?? [])].sort((a,b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999')
    || (a.reported_at ?? '').localeCompare(b.reported_at ?? '') || a.id.localeCompare(b.id));
  const ticketTotal = (entries: OperationsQueueRow[]) => entries.reduce((sum, row) =>
    sum + (row.source === 'ticket' ? row.rollup?.length ?? 1 : 0), 0);
  const counts = Object.fromEntries(Object.entries(byTab).filter(([key]) => key !== 'old')
    .map(([key, entries]) => [key, ticketTotal(entries)])) as Record<Exclude<QueueTab, 'old'>, number>;
  const reviewCounts = Object.fromEntries(Object.entries(byTab).filter(([key]) => key !== 'old')
    .map(([key, entries]) => [key, entries.filter(row => row.source !== 'ticket').length])) as Record<Exclude<QueueTab, 'old'>, number>;
  return { rows: visible, ticketRows: visible.filter(row => row.source === 'ticket'),
    reviewRows: visible.filter(row => row.source !== 'ticket'), counts, reviewCounts };
}
