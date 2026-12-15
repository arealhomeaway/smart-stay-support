import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useDemo } from '@/components/DemoProvider';
import { useHomeTeams } from '@/hooks/useHomeTeam';
import { useTeamBReviews } from './TeamBReviewRows';
import { formatPropertyLabel } from '@/lib/property-label';
import { isOpenWork, liveOperationsTicket, openOperationsTickets, operationsTicketTeam, operationsTicketRow, operationsReviewRow, type OperationsTicket } from '@/lib/operations-queue';

const TICKET_COLS = '*, properties(name, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id, lifecycle_status), work_types(name, functional_role_code)';
const DONE = '(closed,resolved)';

/**
 * Ops Fix 2: open tickets load first and alone decide when the page shows. Closed tickets load
 * only for the Closed filter, and reviews fill in their own counts after.
 */
export function useOperationsQueue(opts: { closed?: boolean } = {}) {
  const { demoMode, demoReady } = useDemo();
  const { homeTeamOf } = useHomeTeams();
  const page = async (closed: boolean) => {
    const rows: OperationsTicket[] = [];
    for (let offset = 0; ; offset += 500) {
      const base = supabase.from('tickets').select(TICKET_COLS).eq('is_demo', demoMode).is('archived_at', null);
      const r = await (closed ? base.in('status', ['closed', 'resolved']) : base.not('status', 'in', DONE)).order('id').range(offset, offset + 499);
      if (r.error) throw r.error;
      rows.push(...r.data as unknown as OperationsTicket[]);
      if (r.data.length < 500) break;
    }
    return rows;
  };
  const open = useQuery({ queryKey: ['operations-queue-tickets', demoMode], enabled: demoReady, refetchInterval: 60_000,
    // Ops Fix 1: shared open rule for live work.
    queryFn: async () => (await page(false)).filter(t => isOpenWork(t)) });
  const closed = useQuery({ queryKey: ['operations-queue-closed-tickets', demoMode], enabled: demoReady && opts.closed === true,
    queryFn: async () => (await page(true)).filter(t => liveOperationsTicket(t)) });
  const tickets = { data: open.data ? [...open.data, ...(closed.data ?? [])] : undefined };
  const reviews = useTeamBReviews(demoMode, demoReady);
  const rows = (tickets.data ?? []).filter(t => operationsTicketTeam(t, homeTeamOf(t.current_action_owner ?? t.assigned_to ?? t.record_owner ?? t.accountable_owner ?? null)) === 'property_operations')
    .map(t => operationsTicketRow(t, formatPropertyLabel(t.properties).primary));
  // A review linked to a ticket is represented by that ticket, never counted twice.
  const reviewRows = (reviews.data?.items ?? []).filter(r => {
    if (r.source === 'routine') return !reviews.data?.routines.get(r.id)?.ticket_id;
    return !(tickets.data ?? []).some(t => 'departure_review_id' in t && t['departure_review_id'] === r.id);
  }).map(operationsReviewRow);
  return { rows: [...rows, ...reviewRows], allTickets: tickets.data ?? [], routines: reviews.data?.routines,
    openTicketCount: openOperationsTickets(tickets.data ?? []).length,
    loading: open.isLoading || (opts.closed === true && closed.isLoading) || !demoReady,
    reviewsLoading: reviews.isLoading, error: open.error ?? closed.error ?? reviews.error,
    refetch: () => Promise.all([open.refetch(), opts.closed === true ? closed.refetch() : null, reviews.refetch()]) };
}
