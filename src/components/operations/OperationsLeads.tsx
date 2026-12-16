import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useLeads } from '@/components/leads/LeadList';
import { useDemo } from '@/components/DemoProvider';
import { useRole } from '@/hooks/useRole';
import { operationsLeadRows,operationsLeadFollowUp } from '@/lib/operations-leads';
import { recordOperationsLeadContact } from '@/lib/operations-leads.functions';
import { leadRegion,stayDatesLabel } from '@/lib/lead-offers';
/** Open email leads in each Direct Bookings view (Ops Fix 3). Same list rule as the rows below. */
export function useEmailLeadCounts(){
 const q=useLeads(),{demoMode}=useDemo();
 return {open:operationsLeadRows(q.data??[],false,demoMode).length,partner:operationsLeadRows(q.data??[],true,demoMode).length};
}
/**
 * Ops Fix 3: email leads shown inside Direct Bookings, as they are. Unanswered ones sit with the
 * open requests, options-sent ones under Waiting on the partner. They stay email leads: the same
 * records, the same Send options and Log follow-up saves, no reply clock and no expiry.
 */
export function EmailLeadRows({sent=false}:{sent?:boolean}){
 const q=useLeads(),qc=useQueryClient(),role=useRole(),{demoMode,demoReady}=useDemo();
 const record=useServerFn(recordOperationsLeadContact);
 const [busy,setBusy]=useState<string|null>(null),[logged,setLogged]=useState<string|null>(null);
 const rows=operationsLeadRows(q.data??[],sent,demoMode);
 const date=(s:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(s));
 async function save(id:string){if(role.readOnly)return;setBusy(id);try{await record({data:{id,action:sent?'follow_up':'options'}});setLogged(id);toast.success(sent?'Follow-up logged. Next one set for 2 days out.':'Options sent. Moved to Waiting on the partner.',{duration:3000});await qc.invalidateQueries({queryKey:['leads']});}catch(e){toast.error(e instanceof Error?e.message:'Not saved. Try again.');}finally{setBusy(null);}}
 if(q.isError)return <p role="alert" className="text-sm text-destructive">Email leads could not be loaded. Try again.</p>;
 if(!demoReady||q.isPending||!rows.length)return null;
 return <section className="space-y-2" aria-label="Email leads" data-testid={sent?'email-leads-sent':'email-leads-new'}><h2 className="text-sm font-semibold">Email leads <span className="text-muted-foreground">{rows.length}</span></h2>
  <ul className="divide-y divide-border rounded-xl border border-border bg-card">{rows.map(l=><li key={l.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 flex-1"><p className="font-semibold">{l.contact_name||l.subject||l.company||'Booking lead'}</p><p className="mt-1 text-sm">{leadRegion(l)} · {l.bedrooms?`${l.bedrooms} bed · `:''}{stayDatesLabel(l)}</p><p className="mt-1 text-xs text-muted-foreground">{sent?`Options sent ${date(l.quote_sent_at??l.created_at)}`:`From email · ${date(l.created_at)}`}</p></div><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-3 py-1 text-xs ${sent?'bg-ops-warning text-ops-warning-foreground':'bg-ops-info text-ops-info-foreground'}`}>{sent?(logged===l.id?'Follow-up logged':operationsLeadFollowUp(l,new Date())):'Needs options'}</span><Button className="min-h-11" disabled={role.readOnly||busy!==null} onClick={()=>void save(l.id)}>{busy===l.id?'Saving...':sent?'Log follow-up':'Send options'}</Button></div></li>)}</ul>
 </section>;
}
