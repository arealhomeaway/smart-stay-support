/** Team B New ticket: what each of the six types sets (Operations spec, New ticket). Pure, no writes. */
import { centralDate } from './team-b-view';
import { centralWallTime } from './guest-touch-base';

export type TeamBTicketTypeKey = 'guest_impacting' | 'standard' | 'pest' | 'cleaning' | 'inspection' | 'lawn';
export type TeamBTicketType = {
  key: TeamBTicketTypeKey; label: string; priority: 'p1' | 'p2' | 'p3';
  workType: string; category: string | null; locked: boolean; daysOut: number; dueHour: number | null;
  lockReason: string | null; tab: 'maintenance' | 'cleaning' | 'inspection' | 'lawn';
};
export const TEAM_B_TICKET_TYPES: TeamBTicketType[] = [
  { key:'guest_impacting', label:'Maintenance: guest-impacting (heat, AC, leak, power)', priority:'p1', workType:'Immediate maintenance', category:null, locked:true, daysOut:0, dueHour:null, lockReason:'Priority 1, guest-impacting. Same-day SLA. Locked.', tab:'maintenance' },
  { key:'standard', label:'Maintenance: standard', priority:'p2', workType:'Ongoing maintenance', category:null, locked:false, daysOut:0, dueHour:null, lockReason:null, tab:'maintenance' },
  { key:'pest', label:'Pest control', priority:'p2', workType:'Ongoing maintenance', category:'pest', locked:false, daysOut:0, dueHour:null, lockReason:null, tab:'maintenance' },
  { key:'cleaning', label:'Cleaning review', priority:'p2', workType:'Cleaning Review Log', category:null, locked:true, daysOut:0, dueHour:16, lockReason:'Cleaning reviews are always due before 4:00 PM. Locked.', tab:'cleaning' },
  { key:'inspection', label:'Inspection review', priority:'p2', workType:'Quarterly inspection review', category:null, locked:false, daysOut:0, dueHour:null, lockReason:null, tab:'inspection' },
  { key:'lawn', label:'Lawn care review', priority:'p3', workType:'Maintenance and landscaping work-order review', category:'lawn', locked:false, daysOut:7, dueHour:null, lockReason:null, tab:'lawn' },
];
export const DEFAULT_TEAM_B_TYPE: TeamBTicketTypeKey = 'standard';
export function teamBType(key: string): TeamBTicketType {
  return TEAM_B_TICKET_TYPES.find(t => t.key === key) ?? TEAM_B_TICKET_TYPES[1]!;
}
function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n)).toISOString().slice(0, 10);
}
/** Guest-ready standards have no window yet: P1 and P2 due today, P3 in 7 days (Central). */
export function teamBTicketDue(key: string, now: Date): { dueOn: string; dueAt: string | null; locked: boolean } {
  const t = teamBType(key);
  const dueOn = addDays(centralDate(now), t.daysOut);
  return { dueOn, dueAt: t.dueHour === null ? null : centralWallTime(dueOn, t.dueHour).toISOString(), locked: t.locked };
}
/** Null when the form can be saved, otherwise the message to show. */
export function newTicketProblem(f: { propertyId: string; description: string; sendWorkOrder: boolean; vendorId: string; scheduledDate?: string }): string | null {
  if (!f.propertyId) return 'Choose a property';
  if (!f.description.trim()) return 'Add a short description';
  if (f.sendWorkOrder && !f.vendorId) return 'Choose a vendor for the work order';
  if (f.sendWorkOrder && !f.scheduledDate) return 'Choose the date for this work before sending it to Breezeway.';
  return null;
}
