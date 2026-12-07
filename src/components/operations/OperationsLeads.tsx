import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLeads } from '@/components/leads/LeadList';
import { useDemo } from '@/components/DemoProvider';
import { useRole } from '@/hooks/useRole';
import { operationsLeadRows,operationsLeadFollowUp } from '@/lib/operations-leads';
import { recordOperationsLeadContact } from '@/lib/operations-leads.functions';
import { leadRegion,stayDatesLabel } from '@/lib/lead-offers';
export function OperationsLeads({sent=false}:{sent?:boolean}){
 const q=useLeads(),qc=useQueryClient(),role=useRole(),{demoMode,demoReady}=useDemo();
 const record=useServerFn(recordOperationsLeadContact);
 const [busy,setBusy]=useState<string|null>(null),[logged,setLogged]=useState<string|null>(null);
 const rows=operationsLeadRows(q.data??[],sent,demoMode);
 const date=(s:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(s));
 async function save(id:string){if(role.readOnly)return;setBusy(id);try{await record({data:{id,action:sent?'follow_up':'options'}});setLogged(id);toast.success(sent?'Follow-up logged. Next one set for 2 days out.':'Options sent. Moved to Leads · Options sent.',{duration:3000});await qc.invalidateQueries({queryKey:['leads']});}catch(e){toast.error(e instanceof Error?e.message:'Not saved. Try again.');}finally{setBusy(null);}}
 return <div className="space-y-5"><header><p className="text-xs font-semibold text-muted-foreground">Team A · Leads</p><h1 className="mt-1 text-3xl font-bold">{sent?'Options sent':'New from email'}</h1><p className="mt-1 text-sm text-muted-foreground">{sent?'Leads we’ve sent home options to, waiting on a reply or due for follow-up.':'Leads tagged from email with the Resolve lead category. No options sent yet.'}</p></header>
 {q.isError?<p role="alert">Leads could not be loaded. Try again.</p>:!demoReady||q.isPending?<Skeleton className="h-64 w-full"/>:<section className="rounded-xl border border-border bg-card" aria-label="Email leads">{!rows.length?<p className="p-5 text-muted-foreground">No leads here right now.</p>:<ul className="divide-y divide-border">{rows.map(l=><li key={l.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 flex-1"><p className="font-semibold">{l.contact_name||l.subject||l.company||'Booking lead'}</p><p className="mt-1 text-sm">{leadRegion(l)} · {l.bedrooms?`${l.bedrooms} bed · `:''}{stayDatesLabel(l)}</p><p className="mt-1 text-xs text-muted-foreground">{sent?`Options sent ${date(l.quote_sent_at??l.created_at)}`:`Tagged from email · ${date(l.created_at)}`}</p></div><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-3 py-1 text-xs ${sent?'bg-ops-warning text-ops-warning-foreground':'bg-ops-info text-ops-info-foreground'}`}>{sent?(logged===l.id?'Follow-up logged':operationsLeadFollowUp(l,new Date())):'Needs options'}</span><Button className="min-h-11" disabled={role.readOnly||busy!==null} onClick={()=>void save(l.id)}>{busy===l.id?'Saving...':sent?'Log follow-up':'Send options'}</Button></div></li>)}</ul>}</section>}
 </div>;
}
