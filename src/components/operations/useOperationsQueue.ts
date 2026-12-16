import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useDemo } from '@/components/DemoProvider';
import { useHomeTeams } from '@/hooks/useHomeTeam';
import { useTeamBReviews } from './TeamBReviewRows';
import { formatPropertyLabel } from '@/lib/property-label';
import { teamATab, teamASourceLabel } from '@/lib/team-a-view';
import { isOpenWork, liveOperationsTicket, openOperationsTickets, operationsTicketTeam, operationsTicketRow, operationsReviewRow, type OperationsTicket } from '@/lib/operations-queue';

const TICKET_COLS = '*, properties(name, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id, lifecycle_status), work_types(name, functional_role_code)';
const DONE = '(closed,resolved)';

/**
 * Ops Fix 2: open tickets load first and alone decide when the page shows. Closed tickets load
 * only for the Closed filter, and reviews fill in their own counts after.
 */
export function useOperationsQueue(opts: { closed?: boolean; team?: 'a' | 'b' } = {}) {
  const teamA = opts.team === 'a';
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
  // Team B reviews are Team B work; Team A shows tickets only.
  const reviews = useTeamBReviews(demoMode, demoReady && !teamA);
  // Ops Fix 3: a touch base follow-up ticket is known by the touch base that opened it.
  const touch = useQuery({ queryKey: ['team-a-touch-base-tickets', demoMode], enabled: demoReady && teamA, staleTime: 60_000,
    queryFn: async () => {
      const r = await supabase.from('routine_controls').select('follow_up_ticket_id').eq('kind', 'guest_touch_base').eq('is_demo', demoMode).not('follow_up_ticket_id', 'is', null).limit(1000);
      if (r.error) throw r.error;
      return new Set((r.data ?? []).map(x => x.follow_up_ticket_id as string));
    } });
  const rows = (tickets.data ?? []).filter(t => operationsTicketTeam(t, homeTeamOf(t.current_action_owner ?? t.assigned_to ?? t.record_owner ?? t.accountable_owner ?? null)) === (teamA ? 'guest_experience' : 'property_operations'))
    .map(t => operationsTicketRow(t, formatPropertyLabel(t.properties).primary, teamA ? { tab: teamATab(t as never, touch.data), sourceLabel: teamASourceLabel(t) } : undefined));
  // A review linked to a ticket is represented by that ticket, never counted twice.
  const reviewRows = teamA ? [] : (reviews.data?.items ?? []).filter(r => {
    if (r.source === 'routine') return !reviews.data?.routines.get(r.id)?.ticket_id;
    return !(tickets.data ?? []).some(t => 'departure_review_id' in t && t['departure_review_id'] === r.id);
  }).map(operationsReviewRow);
  return { rows: [...rows, ...reviewRows], allTickets: tickets.data ?? [], routines: reviews.data?.routines,
    openTicketCount: openOperationsTickets(tickets.data ?? []).length,
    loading: open.isLoading || (opts.closed === true && closed.isLoading) || !demoReady,
    reviewsLoading: !teamA && reviews.isLoading, error: open.error ?? closed.error ?? reviews.error,
    refetch: () => Promise.all([open.refetch(), opts.closed === true ? closed.refetch() : null, reviews.refetch()]) };
}
