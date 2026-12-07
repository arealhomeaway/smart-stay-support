import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { buildModel,useCoverageModel } from '@/components/team/ScheduleTab';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { saveOverride } from '@/lib/coverage-admin.functions';
import { planTimeOff,applyCoverageActions,centralInstant,centralToday,shortDate } from '@/lib/team-schedule';
import { myShiftToday,timeLabel } from '@/lib/my-shift';
import { teamOf,SEAT_LABELS } from '@/lib/coverage-model';
export function OperationsCoverage(){
 const q=useCoverageModel(),qc=useQueryClient(),save=useServerFn(saveOverride);
 const [user,setUser]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[busy,setBusy]=useState(false);
 if(q.isError)return <p role="alert">Coverage could not be loaded. Try again.</p>;
 if(q.isPending||!q.data)return <Skeleton className="h-64 w-full"/>;
 const m=buildModel(q.data),now=new Date(),today=centralToday(now);
 const roles=m.roles.filter(r=>teamOf(r.code)!==null);
 const ids=[...new Set(roles.flatMap(r=>r.current_seat_holder?[r.current_seat_holder]:[]))];
 const people=m.people.filter(p=>ids.includes(p.id));
 async function add(){
  if(!from||!to){toast.error('Add the dates');return;}
  if(!user||to<from){toast.error('Choose a person and valid dates.');return;}
  setBusy(true);
  try{const actions=planTimeOff({roles,userId:user,startsAt:centralInstant(from,0),endsAt:centralInstant(to,1440),note:'Time off',coverUserId:null});
   await applyCoverageActions(actions,{saveOverride:a=>save({data:a}),saveShift:async()=>undefined,deleteShift:async()=>undefined,setSeatHolder:async()=>undefined});
   toast.success(`Time off added for ${people.find(p=>p.id===user)?.full_name??'team member'}. Routing updated.`,{duration:3000});
   setFrom('');setTo('');await qc.invalidateQueries({queryKey:['coverage-model']});
  }catch(e){toast.error(e instanceof Error?e.message:'Time off could not be saved.');}finally{setBusy(false);}
 }
 return <div className="space-y-5"><header><p className="text-xs font-semibold text-muted-foreground">Drives ticket routing and handoffs</p><h1 className="mt-1 text-3xl font-bold">Team & coverage</h1></header>
 <section className="rounded-xl border border-border bg-card p-5"><h2 className="font-semibold">Who's on</h2><ul className="mt-3 divide-y divide-border">{people.map(p=>{
  const held=roles.filter(r=>r.current_seat_holder===p.id),team=held.some(r=>teamOf(r.code)==='property_operations')?'Team B':held.some(r=>teamOf(r.code)==='guest_experience')?'Team A':'Supervisor';
  const shift=myShiftToday({userId:p.id,isCoordinator:team!=='Supervisor',roles,shifts:q.data.shifts,overrides:m.overrides,now});
  const off=m.overrides.filter(o=>o.kind==='off'&&held.some(r=>r.code===o.role_code)&&o.starts_at<=now.toISOString()&&o.ends_at>now.toISOString())[0];
  const working=shift.blocks.some(b=>now>=new Date(centralInstant(today,b.start))&&now<new Date(centralInstant(today,b.end)));
  return <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><strong>{p.full_name??p.email}</strong><span className="text-sm text-muted-foreground"> · {team} · {shift.blocks.length?shift.blocks.map(b=>`${timeLabel(b.start)} to ${timeLabel(b.end)}`).join(', '):held.map(r=>SEAT_LABELS[r.code]??r.name).join(', ')}</span></div><span className={`rounded-full px-3 py-1 text-xs ${working&&!off?'bg-ops-source text-ops-source-foreground':'bg-ops-warning text-ops-warning-foreground'}`}>{off?`Off: ${shortDate(off.starts_at.slice(0,10))} to ${shortDate(off.ends_at.slice(0,10))}`:working?'Working':'Off shift'}</span></li>;
 })}</ul></section>
 {m.canEdit&&<section className="space-y-3 rounded-xl border border-border bg-card p-5"><h2 className="font-semibold">Add time off</h2><div className="grid gap-3 sm:grid-cols-3"><div className="space-y-1"><Label>Person</Label><Select value={user} onValueChange={setUser}><SelectTrigger className="min-h-11" aria-label="Person"><SelectValue placeholder="Choose a person"/></SelectTrigger><SelectContent>{people.map(p=><SelectItem key={p.id} value={p.id}>{p.full_name??p.email??'Team member'}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1"><Label htmlFor="coverage-first">First date</Label><Input id="coverage-first" type="date" value={from} onChange={e=>{setFrom(e.target.value);if(!to)setTo(e.target.value);}}/></div><div className="space-y-1"><Label htmlFor="coverage-last">Last date</Label><Input id="coverage-last" type="date" value={to} onChange={e=>setTo(e.target.value)}/></div></div><Button className="min-h-11" disabled={!user||busy} onClick={()=>void add()}>{busy?'Saving...':'Add time off'}</Button><p className="text-sm text-muted-foreground">Tickets and handoffs skip anyone marked off on those dates.</p></section>}
 </div>;
}
