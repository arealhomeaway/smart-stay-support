/**
 * Ops Fix 3: the one New ticket form's type list for both teams. Pure, no writes.
 * Team B types keep their rules in team-b-new-ticket.ts; the other types pick an existing
 * work type, so priority, response times, playbook steps and routing stay the existing rules.
 */
import { teamBType, type TeamBTicketType, type TeamBTicketTypeKey } from './team-b-new-ticket';

export type NewTicketTypeKey = 'guest_complaint' | 'cleaning_complaint' | 'lockout' | 'booking' | TeamBTicketTypeKey | 'other';
export type NewTicketType = {
  key: NewTicketTypeKey; label: string;
  /** Team B type whose saved rules apply unchanged. */
  teamB: TeamBTicketTypeKey | null;
  /** Existing work type by name. Null leaves the problem to be read from the description. */
  workType: (guestActive: boolean) => string | null;
  /** Guided checklist category (ticket-checklists.ts), used only while its switch is on. */
  checklist: string | null;
};
const fixed = (name: string | null) => () => name;
const b = (key: TeamBTicketTypeKey): NewTicketType => {
  const t: TeamBTicketType = teamBType(key);
  return { key, label: t.label, teamB: key, workType: fixed(t.workType), checklist: null };
};
export const NEW_TICKET_TYPES: NewTicketType[] = [
  { key: 'guest_complaint', label: 'Guest complaint', teamB: null, workType: fixed('Current or past guest request'), checklist: 'other_complaint' },
  { key: 'cleaning_complaint', label: 'Cleaning complaint', teamB: null, workType: g => g ? 'Immediate cleaning need' : 'Ongoing cleaning need', checklist: 'cleaning' },
  { key: 'lockout', label: 'Lockout or access problem', teamB: null, workType: fixed('Lock offline or low-battery alert'), checklist: 'lockout' },
  { key: 'booking', label: 'Booking or reservation issue', teamB: null, workType: fixed('Current or past guest request'), checklist: 'booking' },
  b('guest_impacting'), b('standard'), b('pest'), b('cleaning'), b('inspection'), b('lawn'),
  { key: 'other', label: 'Other', teamB: null, workType: fixed(null), checklist: null },
];
export function newTicketType(key: string | null | undefined): NewTicketType | null {
  return NEW_TICKET_TYPES.find(t => t.key === key) ?? null;
}
/** The type a launch context starts on. Empty means the person picks one. */
export function startingTicketType(c: { type?: string; workOrder?: string; review?: string; feedback?: string; departureReview?: string; lead?: string }): NewTicketTypeKey | '' {
  const asked = newTicketType(c.type);
  if (asked) return asked.key;
  if (c.review || c.workOrder) return 'standard';
  if (c.departureReview) return 'cleaning_complaint';
  if (c.feedback) return 'guest_complaint';
  if (c.lead) return 'booking';
  return '';
}
/** Search keys every New ticket link may carry, old links included. */
export const NEW_TICKET_SEARCH_KEYS = ['property', 'lead', 'project', 'from', 'origin', 'feedback', 'departureReview', 'workOrder', 'review', 'description', 'type', 'kind'] as const;
export type NewTicketSearch = {
  property?: string; lead?: string; project?: string; from?: string; origin?: string;
  kind?: 'activity' | 'ops' | 'maintenance';
  feedback?: string; departureReview?: string; workOrder?: string;
  /** Guest review (guest_feedback id) this ticket is created from. */
  review?: string; description?: string; type?: string;
};
const UUID = /^[0-9a-f-]{36}$/i;
export function parseNewTicketSearch(search: Record<string, unknown>): NewTicketSearch {
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const out: NewTicketSearch = {};
  for (const k of ['property', 'lead', 'project', 'from', 'origin'] as const) { const v = str(search[k]); if (v) out[k] = v; }
  for (const k of ['feedback', 'departureReview', 'workOrder', 'review'] as const) { const v = str(search[k]); if (v && UUID.test(v)) out[k] = v; }
  const description = str(search['description']); if (description) out.description = description.slice(0, 300);
  const type = newTicketType(str(search['type'])); if (type) out.type = type.key;
  const kind = str(search['kind']);
  if (kind === 'activity' || kind === 'ops' || kind === 'maintenance') out.kind = kind;
  return out;
}
