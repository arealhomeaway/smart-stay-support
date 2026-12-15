/** Shared arrival read model. Stored check progress, never browser-only answers. */
import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { ArrivalResult } from './arrival-check';
import type { PropertyLabelFields } from './property-label';

export type ArrivalWorkspace = {
  id: string; ticket_id: string; home: string; property_id: string | null;
  arrival_on: string; check_in_at: string; deadline_at: string; time_zone: string;
  guest_first_name: string | null; guests: number | null; pets: number | null;
  owner_stay: boolean; late_booking: boolean; is_test: boolean;
  status: 'open' | 'complete' | 'cancelled'; result: ArrivalResult | null;
  outcome: 'ready' | 'issue' | null; lock_connected: boolean | null; lock_note: string | null;
  lock_brand: string | null; lock_live?: string | null;
  issue_text: string | null; backup_plan: string | null; issue_ticket_id: string | null;
  completed_at: string | null; completed_by_name: string | null;
  steps: Record<string, unknown>; recheck_flag: boolean; four_steps_enabled?: boolean;
  guest_informed: string[]; booked_at?: string | null;
  guidebook_url?: string | null;
  team_a_visibility_enabled?: boolean;
};

type Rpc = { rpc: (name: string, args: Record<string, unknown>) => Promise<{data: unknown; error: { message: string } | null}> };
export const arrivalRpc = supabase as unknown as Rpc;

export type ArrivalListRow = {
  id: string; ticket_id: string; home_label: string; property_id: string | null;
  arrival_on: string; check_in_at: string; steps: Record<string, unknown>;
  recheck_flag: boolean; status: 'open' | 'complete'; booked_at: string | null;
  properties: PropertyLabelFields | null;
  deadline_at?: string | null; result?: string | null;
  /** A check-in on a later day: listed under Coming up, opens on its arrival day. */
  upcoming?: boolean;
};

export function arrivalListOptions(demoMode: boolean) {
  return queryOptions({
    queryKey: ['routine-arrival-checks', demoMode],
    queryFn: async (): Promise<ArrivalListRow[]> => {
      const {data, error} = await arrivalRpc.rpc('operations_arrival_list', {_demo: demoMode});
      if (error) throw new Error('Arrival checks could not load.');
      if (!Array.isArray(data)) throw new Error('Arrival checks could not load.');
      const rows = data as ArrivalListRow[];
      // Ops Fix 2: due time and saved result for each row; coming check-ins once their reader is approved.
      const ids = rows.map(r => r.id);
      const [extra, upcoming] = await Promise.all([
        ids.length ? supabase.from('arrival_checks').select('id, deadline_at, result').in('id', ids) : Promise.resolve({data: [], error: null}),
        arrivalRpc.rpc('operations_arrival_upcoming', {_demo: demoMode}),
      ]);
      const byId = new Map((extra.data ?? []).map(e => [e.id, e]));
      const later = !upcoming.error && Array.isArray(upcoming.data) ? (upcoming.data as ArrivalListRow[]).map(r => ({...r, status: 'open' as const, steps: {}, recheck_flag: false, upcoming: true})) : [];
      const have = new Set(rows.map(r => r.id));
      return [...rows.map(r => ({...r, deadline_at: byId.get(r.id)?.deadline_at ?? null, result: byId.get(r.id)?.result ?? null})), ...later.filter(r => !have.has(r.id))];
    },
    refetchInterval: 60_000,
  });
}

export function arrivalWorkspaceOptions(ticketId: string) {
  return queryOptions({
    queryKey: ['arrival-check', ticketId],
    queryFn: async (): Promise<ArrivalWorkspace | null> => {
      const { data, error } = await arrivalRpc.rpc('arrival_check_for_ticket', { _ticket_id: ticketId });
      if (error) throw new Error(error.message);
      if (!data) return null;
      const check = data as ArrivalWorkspace;
      // The guarded reader carries progress and references together. Never add an own-ticket
      // identity gate after it: Team A must see unclaimed and other coordinators' arrivals.
      if (check.team_a_visibility_enabled) return check;
      // Retain existing note reads before the staged reader is applied; no table-access widening.
      const notes = await supabase.from('ticket_activity').select('external_id').eq('ticket_id', ticketId).eq('event_type', 'arrival_guest_informed');
      if (notes.error) throw new Error(notes.error.message);
      return {
        ...check, booked_at: check.booked_at ?? null,
        guest_informed: (notes.data ?? []).flatMap(n => n.external_id ? [n.external_id] : []),
      };
    },
    refetchInterval: 60_000,
  });
}
