import type { LeadRow } from '@/lib/lead-types';
import { centralDate } from '@/lib/team-b-view';
export const OPERATIONS_LEAD_FOLLOW_UP_HOURS = 48;
export function leadNextFollowUp(at: string): string {
  return new Date(Date.parse(at) + OPERATIONS_LEAD_FOLLOW_UP_HOURS * 3600_000).toISOString();
}
export function isOperationsEmailLead(l: LeadRow): boolean {
  // Direct Bookings retains its own quote and approval path.
  return l.kind !== 'direct_booking' && (l.source === 'email' || (typeof l.source_detail === 'object' && l.source_detail !== null && !Array.isArray(l.source_detail) && (l.source_detail['system'] === 'outlook' || l.source_detail['origin'] === 'outlook')));
}
export function operationsLeadRows(rows: LeadRow[], sent: boolean, demo: boolean): LeadRow[] {
  return rows.filter(l => l.is_demo === demo && isOperationsEmailLead(l) && !['converted','lost'].includes(l.stage) && Boolean(l.quote_sent_at) === sent)
    .sort((a,b) => sent ? (a.follow_up_due_at ?? '9999').localeCompare(b.follow_up_due_at ?? '9999') : a.created_at.localeCompare(b.created_at));
}
export function operationsLeadFollowUp(l: Pick<LeadRow,'follow_up_due_at'>, now: Date): string {
  const due=l.follow_up_due_at;
  if(!due) return 'Follow-up not set';
  const day=centralDate(new Date(due)),today=centralDate(now);
  if(day<today) return 'Follow-up overdue';
  if(day===today) return 'Follow-up due today';
  const days=Math.round((Date.parse(`${day}T12:00:00Z`)-Date.parse(`${today}T12:00:00Z`))/86400000);
  return `Follow-up in ${days} ${days===1?'day':'days'}`;
}
