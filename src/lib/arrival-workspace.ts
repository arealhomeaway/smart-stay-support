/** Shared arrival read model. Stored check progress, never browser-only answers. */
import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { ArrivalResult } from './arrival-check';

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
};

type Rpc = { rpc: (name: string, args: Record<string, unknown>) => Promise<{data: unknown; error: { message: string } | null}> };
export const arrivalRpc = supabase as unknown as Rpc;

export function arrivalWorkspaceOptions(ticketId: string) {
  return queryOptions({
    queryKey: ['arrival-check', ticketId],
    queryFn: async (): Promise<ArrivalWorkspace | null> => {
      const { data, error } = await arrivalRpc.rpc('arrival_check_for_ticket', { _ticket_id: ticketId });
      if (error) throw new Error(error.message);
      if (!data) return null;
      const check = data as ArrivalWorkspace;
      const [progress, notes] = await Promise.all([
        supabase.from('arrival_checks').select('steps, recheck_flag, property_id, ownerrez_booking_id').eq('id', check.id).single(),
        supabase.from('ticket_activity').select('external_id').eq('ticket_id', ticketId).eq('event_type', 'arrival_guest_informed'),
      ]);
      if (progress.error) throw new Error(progress.error.message);
      if (notes.error) throw new Error(notes.error.message);
      return {
        ...check, property_id: progress.data.property_id,
        steps: (progress.data.steps ?? {}) as Record<string, unknown>,
        recheck_flag: Boolean(progress.data.recheck_flag), booked_at: check.booked_at ?? null,
        guest_informed: (notes.data ?? []).flatMap(n => n.external_id ? [n.external_id] : []),
      };
    },
    refetchInterval: 60_000,
  });
}
