import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { RequireCapability } from '@/components/RequireCapability';
import { useDemo } from '@/components/DemoProvider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AllOpenTicketsTable } from '@/components/operations/AllOpenTicketsTable';
import { OverdueArrivalChecksCard } from '@/components/operations/OverdueArrivalChecksCard';
import { openOperationsTickets } from '@/lib/operations-queue';
import type { OpenRow } from '@/lib/oversight-bulk';
export const Route=createFileRoute('/_authenticated/oversight')({
 head:()=>({meta:[{title:'Oversight · Resolve Operations'},{name:'description',content:'Open Operations tickets across both teams, with shared queue context and bulk tools.'},{property:'og:title',content:'Oversight · Resolve Operations'},{property:'og:description',content:'Review open tickets, ownership and due dates across both teams.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 component:()=> <RequireCapability capability="oversight" title="Oversight"><Oversight/></RequireCapability>,
});
function Oversight(){
 const {demoMode,demoReady}=useDemo();
 const q=useQuery({queryKey:['oversight',demoMode],enabled:demoReady,queryFn:async()=>{
  const rows=[];
  for(let from=0;;from+=500){const r=await supabase.from('tickets').select('*, properties(name, nickname, address_line1, unit, city, state, postal_code, lifecycle_status), work_types(name), handoff_carryovers(ticket_id)').eq('is_demo',demoMode).is('archived_at',null).not('status','in','(resolved,closed,cancelled)').order('id').range(from,from+499);if(r.error)throw r.error;rows.push(...(r.data??[]));if((r.data??[]).length<500)break;}
  return rows;
 }});
 const data=q.data??[];
 const onboarding=data.filter(t=>t.properties?.lifecycle_status==='onboarding' && (t.breezeway_task_id || t.external_source==='breezeway')).length;
 const open=openOperationsTickets(data,{demo:demoMode});
 return <div className="space-y-5"><header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold text-muted-foreground">Supervisors</p><h1 className="mt-1 text-3xl font-bold">Oversight</h1><p className="mt-1 text-sm text-muted-foreground">The same queue view the teams see, across both teams, with bulk tools.</p></div><div className="rounded-lg border border-border bg-card px-5 py-3 text-right" data-testid="open-ticket-count"><p className="text-3xl font-bold tabular-nums">{demoReady&&!q.isPending?open.length:'…'}</p><p className="text-xs text-muted-foreground">Open tickets</p></div></header>
 <div className="grid gap-4 md:grid-cols-2"><OverdueArrivalChecksCard/><section className="rounded-xl border border-border bg-card p-5"><h2 className="text-sm text-muted-foreground">Onboarding work orders in Operations</h2><p className="mt-2 text-3xl font-bold">{demoReady&&!q.isPending?onboarding:'…'}</p><p className="mt-2 text-sm text-muted-foreground">Work orders on properties still in Onboarding are filtered out of every Operations queue.</p></section></div>
 {q.isError?<div role="alert"><p>Open tickets could not be loaded.</p><Button variant="outline" onClick={()=>void q.refetch()}>Try again</Button></div>:!demoReady||q.isPending?<Skeleton className="h-64 w-full"/>:<AllOpenTicketsTable tickets={open as OpenRow[]}/>}
 </div>;
}
