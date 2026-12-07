import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDemo } from '@/components/DemoProvider';
import { useRole } from '@/hooks/useRole';
import { displayName, useCurrentUserId, useStaffDirectory } from '@/hooks/useTeam';
import { useMyShift } from '@/components/home/MyShift';
import { useMyDueToday } from '@/components/home/ShiftEndBanner';
import { defaultReceiver, handoffAt, myTeamToday, type HandoffDefault, type HandoffTicket } from '@/lib/my-shift';
import { immediateHandoffItem } from '@/lib/operations-handoff';
import { formatPropertyLabel } from '@/lib/property-label';
import { OperationsPriority } from '@/components/operations/TeamBQueue';
import { dueDateLabel } from '@/lib/ticket-due-date';

export const Route = createFileRoute('/_authenticated/prepare-handoffs')({
  head: () => ({ meta: [
    { title:'Prepare your handoffs · Resolve Operations' },
    { name:'description',content:'Pass same-day tickets to the next scheduled teammate in one tap.' },
    { property:'og:title',content:'Prepare your handoffs · Resolve Operations' },
    { property:'og:description',content:'Same-day tickets, optional notes and scheduled handoffs.' },
    { property:'og:type',content:'website' },{ name:'twitter:card',content:'summary' },
  ] }), component: PrepareHandoffs,
});
type Row = HandoffTicket & { due_on?: string|null; properties?: Parameters<typeof formatPropertyLabel>[0] };
function PrepareHandoffs() {
  const userId=useCurrentUserId(),role=useRole(),qc=useQueryClient();
  const { demoMode,demoReady }=useDemo();
  const staff=useStaffDirectory(),shift=useMyShift(userId,role.roles.includes('tech'));
  const at=useMemo(()=>shift.data?.shift ? handoffAt('end_of_shift',shift.data.shift) : new Date().toISOString(),[shift.data]);
  const myTeam=shift.data?.shift ? myTeamToday(shift.data.shift) : null;
  const due=useMyDueToday(userId,demoReady);
  const defaults=useQuery({ queryKey:['shift-handoff-defaults',at],enabled:demoReady,queryFn:async()=>{
    const r=await supabase.rpc('shift_handoff_defaults',{_at:at});if(r.error)throw r.error;return (r.data??[]) as HandoffDefault[];
  }});
  const ready=useQuery({queryKey:['operations-shift-handoff-ready'],enabled:demoReady,retry:false,queryFn:async()=>{
    const r=await supabase.rpc('operations_shift_handoff_ready' as never);return !r.error && r.data===true;
  }});
  const [notes,setNotes]=useState<Record<string,string>>({}),[busy,setBusy]=useState<string|null>(null);
  const [sent,setSent]=useState<Record<string,{row:Row;name:string}>>({});
  const rows=(due.data??[]) as unknown as Row[];
  const nameOf=(id:string|null|undefined)=>displayName((staff.data??[]).find(p=>p.id===id)??null);
  const receiver=(t:Row)=>defaultReceiver(t,defaults.data??[],myTeam);
  async function send(list:Row[],key:string) {
    if(role.readOnly || !ready.data || busy)return;
    setBusy(key);
    try {
      const items=list.map(t=>immediateHandoffItem(t.id,receiver(t)?.user_id??null,notes[t.id]??''));
      const r=await supabase.rpc('end_my_shift',{_kind:'end_of_shift',_at:at,_items:items,_nothing:false,_demo:demoMode});
      if(r.error)throw new Error(r.error.message);
      setSent(prev=>({...prev,...Object.fromEntries(list.map(t=>[t.id,{row:t,name:nameOf(receiver(t)?.user_id)}]))}));
      toast.success(key==='all'?'All same-day tickets handed off':`Handed off to ${nameOf(receiver(list[0]??{} as Row)?.user_id)}`,{duration:3000});
      await Promise.all(['my-due-today','home-my-work','team-queue','team-queue-handoffs','shift-handoffs'].map(k=>qc.invalidateQueries({queryKey:[k]})));
    } catch(e){toast.error(e instanceof Error?e.message:'Not handed off. Try again.');} finally{setBusy(null);}
  }
  if(!demoReady || due.isPending || defaults.isPending)return <Skeleton className="h-64 w-full"/>;
  const available=rows.filter(t=>!sent[t.id]);
  const displayed=[...available,...Object.values(sent).map(s=>s.row)];
  return <div className="space-y-5" data-tour="prepare-handoffs">
    <header className="flex flex-wrap items-start justify-between gap-3"><div>
      <p className="text-xs font-semibold text-muted-foreground">Replaces the Telegram handoff chat</p>
      <h1 className="mt-1 text-3xl font-bold">Prepare your handoffs</h1>
      <p className="mt-1 text-sm text-muted-foreground">Your open tickets with a same-day SLA. Each goes to the next person on your team's schedule.</p>
    </div><Button className="min-h-11" data-tour="hand-off-all" disabled={!ready.data||role.readOnly||!available.length||available.some(t=>!receiver(t)?.user_id)||busy!==null} onClick={()=>void send(available,'all')}>Hand off all</Button></header>
    {(due.isError||defaults.isError)&&<p role="alert">Handoffs could not be loaded. Try again.</p>}
    {!ready.data && <p role="status" className="text-sm text-muted-foreground">Immediate handoffs are not ready yet.</p>}
    <section className="overflow-hidden rounded-xl border border-border bg-card" aria-label="Same-day tickets">
      {!displayed.length?<p className="p-5 text-sm text-muted-foreground">No open same-day tickets. You're clear to log off.</p>:<ul className="divide-y divide-border">{displayed.map(t=><li key={t.id} className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><OperationsPriority priority={t.priority}/><Button asChild variant="link" className="h-auto min-h-11 whitespace-normal px-0 text-left"><Link to="/tickets/$ticketId" params={{ticketId:t.id}}>{t.title??'Ticket'}</Link></Button></div>
          <p className="text-sm text-muted-foreground">{formatPropertyLabel(t.properties).primary} · due {t.due_on?dueDateLabel(t.due_on):'today'} · {t.status.replace(/_/g,' ')}</p></div>
          {sent[t.id]?<span className="rounded-full bg-ops-source px-3 py-2 text-sm text-ops-source-foreground">Handed to {sent[t.id]?.name}</span>:<Button variant="outline" className="min-h-11" disabled={!ready.data||role.readOnly||!receiver(t)?.user_id||busy!==null} onClick={()=>void send([t],t.id)}>{receiver(t)?.user_id?`Hand off to ${nameOf(receiver(t)?.user_id)}`:'Nobody else on the schedule'}</Button>}
        </div>{!sent[t.id]&&<label className="block space-y-1 text-sm">Handoff note<Input aria-label={`Handoff note: ${t.title??'Ticket'}`} placeholder="What's done, what's next" maxLength={2000} value={notes[t.id]??''} onChange={e=>setNotes(n=>({...n,[t.id]:e.target.value}))}/></label>}
      </li>)}</ul>}
    </section>
  </div>;
}
