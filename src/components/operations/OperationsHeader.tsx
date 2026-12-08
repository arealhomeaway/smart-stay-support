import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, ClipboardCheck, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRole } from '@/hooks/useRole';
import { useSeat } from '@/hooks/useSeat';
import { supabase } from '@/integrations/supabase/client';
import { useMyDueToday } from '@/components/home/ShiftEndBanner';
import { useMyShift } from '@/components/home/MyShift';
import { timeLabel } from '@/lib/my-shift';
import { openRecordRoutine } from '@/components/routines/RecordRoutinePanel';

export function OperationsHeader({property,recordWork,recordRoutine}:{property?:string;recordWork:boolean;recordRoutine:boolean}){
 const role=useRole(),seat=useSeat();
 const due=useMyDueToday(role.userId,true),shift=useMyShift(role.userId,role.roles.includes('tech'));
 const profile=useQuery({queryKey:['operations-header-name',role.userId],enabled:Boolean(role.userId),queryFn:async()=>{
  if(!role.userId)return null;
  const r=await supabase.from('profiles').select('full_name').eq('id',role.userId).maybeSingle();
  if(r.error)throw r.error;
  return r.data;
 }});
 const first=profile.data?.full_name?.trim().split(/\s+/)[0]??role.identityLabel;
 const team=seat.isGuestExperience?'Team A':seat.isPropertyOperations?'Team B':role.can('oversight')?'Supervisors':'Operations';
 const hours=shift.data?.shift.blocks.map(b=>`${timeLabel(b.start)} to ${timeLabel(b.end)}`).join(', ');
 const n=due.data?.length??0;
 return <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
  <div className="flex items-center gap-2"><span className="text-xl font-bold">Resolve</span><span className="rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">Operations</span></div>
  <div className="ml-auto flex flex-wrap items-center gap-2">
   {recordWork&&<Button asChild className="min-h-11"><Link to="/team-b/new-ticket" search={property?{property}:{}}><Plus className="size-4"/>New ticket</Link></Button>}
   {recordRoutine&&<Button className="min-h-11" variant="outline" onClick={()=>openRecordRoutine()}><ClipboardCheck className="size-4"/>Record routine work</Button>}
   <Button asChild variant="ghost" size="icon" className="relative min-h-11 min-w-11"><Link to="/prepare-handoffs" aria-label="Notifications"><Bell className="size-4"/>{n>0&&<span className="absolute right-0 top-0 rounded-full bg-ops-warning px-1.5 text-xs text-ops-warning-foreground">{n}</span>}</Link></Button>
  </div>
  <p className="w-full text-right text-xs text-muted-foreground sm:w-auto">Viewing as {first} · {team}{hours?`, ${hours}`:''}</p>
 </div>;
}