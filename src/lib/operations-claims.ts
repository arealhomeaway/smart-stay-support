import type { ClaimRow } from '@/lib/claim-types';
export type ClaimTeamFilter = 'all' | 'guest_experience' | 'property_operations' | 'supervisors';
export function operationsClaimRows(rows: ClaimRow[], filter: ClaimTeamFilter, ownerTeam: (id: string) => string | null, demo: boolean) {
  return rows.filter(c => c.is_demo===demo && c.stage!=='closed' && (filter==='all' || (!!c.assigned_to && (filter==='supervisors' ? ownerTeam(c.assigned_to)==='leadership' : ownerTeam(c.assigned_to)===filter))))
    .sort((a,b)=>(a.deadline_on??'9999').localeCompare(b.deadline_on??'9999') || a.created_at.localeCompare(b.created_at));
}
