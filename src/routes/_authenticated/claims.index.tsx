import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useClaims,usePropertyNames } from '@/components/claims/ClaimList';
import { ClaimDrawer } from '@/components/claims/ClaimDrawer';
import { useRole } from '@/hooks/useRole';
import { displayName,useStaffDirectory } from '@/hooks/useTeam';
import { useHomeTeams } from '@/hooks/useHomeTeam';
import { useDemo } from '@/components/DemoProvider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CLAIM_TYPE_LABELS,GUIDED_STEPS,GUIDED_STEP_LABELS,guidedStep,formatMoney } from '@/lib/claims';
import { operationsClaimRows,type ClaimTeamFilter } from '@/lib/operations-claims';
import { plainDate } from '@/lib/claim-coordinator';
import type { ClaimRow } from '@/lib/claim-types';
export const Route=createFileRoute('/_authenticated/claims/')({head:()=>({meta:[
 {title:'Claims · Resolve Operations'},{name:'description',content:'Open claims for both teams, with evidence, amounts and filing deadlines.'},
 {property:'og:title',content:'Claims · Resolve Operations'},{property:'og:description',content:'One list for both teams and supervisors, using the existing seven-step claim workflow.'},
 {property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},
]}),component:ClaimsHome});
function ClaimsHome(){
 const q=useClaims(),names=usePropertyNames(),staff=useStaffDirectory(),role=useRole(),teams=useHomeTeams();
 const {demoMode,demoReady}=useDemo();
 const [filter,setFilter]=useState<ClaimTeamFilter>('all'),[open,setOpen]=useState<ClaimRow|null>(null);
 const rows=operationsClaimRows(q.data??[],filter,teams.homeTeamOf,demoMode);
 const money=(n:number|null)=>n===null?'Not yet':formatMoney(n);
 return <div className="min-w-0 space-y-5">
  <header><p className="text-xs font-semibold text-muted-foreground">Both teams and supervisors</p><h1 className="mt-1 text-3xl font-bold">Claims</h1><p className="mt-1 text-sm text-muted-foreground">Seven steps per claim. Proof files required. Finance closes it out.</p></header>
  <div className="flex flex-wrap gap-2" aria-label="Claim team">{([['all','All'],['guest_experience','Team A'],['property_operations','Team B'],['supervisors','Supervisors']] as const).map(([key,label])=><Button key={key} variant="outline" className={`min-h-11 rounded-full ${filter===key?'bg-foreground text-background hover:bg-foreground hover:text-background':''}`} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</Button>)}</div>
  {q.isError?<p role="alert">Claims could not be loaded. Try again.</p>:!demoReady||q.isPending?<Skeleton className="h-64 w-full"/>:<section className="max-w-full overflow-x-auto rounded-xl border border-border bg-card" aria-label="Open claims"><table className="w-full min-w-[1050px] text-sm"><thead className="bg-ops-table-header text-left text-xs text-muted-foreground"><tr>{['Claim','Property','Step','Requested','Approved','Received','Owner','Deadline'].map(h=><th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y divide-border">{rows.map(c=><tr key={c.id} className="align-top"><td className="p-3"><Button variant="link" className="h-auto min-h-11 whitespace-normal px-0 text-left font-semibold" onClick={()=>setOpen(c)}>{CLAIM_TYPE_LABELS[c.claim_type]} · {c.title}</Button></td><td className="p-3">{names.data?.get(c.property_id??'')??'Property unlinked'}</td><td className="p-3">Step {GUIDED_STEPS.indexOf(guidedStep(c))+1} of 7 · {GUIDED_STEP_LABELS[guidedStep(c)]}</td><td className="p-3">{money(c.submitted_amount)}</td><td className="p-3">{money(c.approved_amount)}</td><td className="p-3">{money(c.recovered_amount)}</td><td className="p-3">{c.assigned_to?displayName((staff.data??[]).find(p=>p.id===c.assigned_to)):'Unclaimed'}</td><td className="p-3 whitespace-nowrap">{c.deadline_on?plainDate(c.deadline_on):'Not set'}</td></tr>)}{!rows.length&&<tr><td colSpan={8} className="p-5 text-muted-foreground">No open claims.</td></tr>}</tbody></table></section>}
  <ClaimDrawer claim={open} people={staff.data??[]} canEdit={!role.readOnly} propertyName={names.data?.get(open?.property_id??'')??''} onClose={()=>setOpen(null)}/>
 </div>;
}
