/** One arrival checklist shared by the ticket drawer and the dedicated page. */
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, ExternalLink, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { useGuidebookLink } from '@/components/property/GuidebookLinkCard';
import { arrivalDateTime, arrivalProgress, arrivalGuestInformedKey, lastClean, openMaintenance, type ArrivalStep, type MirrorOrder } from '@/lib/arrival-check';
import { arrivalWorkspaceOptions, arrivalRpc } from '@/lib/arrival-workspace';
import { breezewayTaskLink } from '@/lib/breezeway-bridge';

export function ArrivalCheckPanel({ ticketId, propertyId, readOnly }: {ticketId: string; propertyId: string | null; readOnly: boolean}) {
  const qc = useQueryClient();
  const q = useQuery(arrivalWorkspaceOptions(ticketId));
  const [pending, setPending] = useState<string | null>(null);
  const mirror = useQuery({
    queryKey: ['arrival-mirror', propertyId], enabled: Boolean(propertyId), refetchInterval: 60_000,
    queryFn: async () => {
      if (!propertyId) return [];
      const {data, error} = await supabase.from('breezeway_work_orders')
        .select('breezeway_task_id, name, department, status, stage, breezeway_created_at, finished_at, scheduled_date, report_url')
        .eq('property_id', propertyId).order('breezeway_created_at', {ascending: false}).limit(300);
      if (error) throw new Error(error.message);
      return (data ?? []) as MirrorOrder[];
    },
  });
  const guidebook = useGuidebookLink(propertyId);
  const c = q.data;
  if (q.isPending) return <p className="py-6 text-sm text-muted-foreground">Loading arrival check...</p>;
  if (q.error) return <p role="alert" className="py-6 text-sm text-destructive">Arrival check could not load. <Button variant="link" onClick={() => void q.refetch()}>Try again</Button></p>;
  if (!c) return <p className="py-6 text-sm text-muted-foreground">Arrival check is not available.</p>;
  const clean = lastClean(mirror.data ?? [], c.arrival_on);
  const maintenance = openMaintenance(mirror.data ?? []);
  const done = c.status !== 'open';
  const blocked = readOnly || done || pending !== null;
  const guidebookUrl = c.guidebook_url || guidebook.data;
  const cleanReady = Boolean(clean?.done && clean.approved);
  // Approved Dec 8: a home with no clean on record may pass step 1 as a logged, named exception.
  const noCleanOnRecord = !mirror.isPending && !mirror.error && mirror.data !== undefined && clean === null;

  async function refresh() {
    await Promise.all(['arrival-check', 'routine-arrival-checks', 'ticket', 'team-queue', 'home-my-work'].map(key => qc.invalidateQueries({queryKey: [key]})));
  }
  async function step(key: ArrivalStep, value: boolean, recheck?: boolean) {
    if (blocked || !c) return;
    setPending(key);
    try {
      const {error} = await arrivalRpc.rpc('save_arrival_check_step', {
        _check_id: c.id, _step: key, _done: value, ...(recheck === undefined ? {} : {_recheck: recheck}),
      });
      if (error) throw new Error(error.message);
      await refresh();
      if (recheck === true) toast.success('Reminder set. This check stays flagged until the clean is approved.');
    } catch(e) { toast.error(e instanceof Error ? e.message : 'Not saved. Try again.'); }
    finally {setPending(null);}
  }
  async function inform(order: MirrorOrder) {
    if (blocked || !c) return;
    const body = `Guest informed about ${order.name || 'Work order'}`;
    setPending(`guest:${order.breezeway_task_id}`);
    try {
      const {data, error: authError} = await supabase.auth.getUser();
      if (authError || !data.user) throw new Error('Please sign in again.');
      const {error} = await supabase.from('ticket_activity').insert({ticket_id: ticketId, author_id: data.user.id, kind: 'note', event_type: 'arrival_guest_informed', external_id: arrivalGuestInformedKey(ticketId, order.breezeway_task_id), body, internal: true});
      if (error) throw new Error(error.message);
      await refresh();
      toast.success(`Noted on the ticket: guest informed about ${order.name || 'Work order'}`);
    } catch(e) {toast.error(e instanceof Error ? e.message : 'Not saved. Try again.');}
    finally {setPending(null);}
  }
  async function noCleanChecked(value: boolean) {
    if (blocked || !c || !noCleanOnRecord) return;
    setPending('clean');
    try {
      const {data, error: authError} = await supabase.auth.getUser();
      if (authError || !data.user) throw new Error('Please sign in again.');
      const {error} = await arrivalRpc.rpc('save_arrival_check_step', {_check_id: c.id, _step: 'clean', _done: value});
      if (error) throw new Error(error.message);
      if (value) {
        const {error: noteError} = await supabase.from('ticket_activity').insert({ticket_id: ticketId, author_id: data.user.id, kind: 'note', event_type: 'arrival_no_clean_checked', body: 'No clean on record. Checked.', internal: true});
        if (noteError) throw new Error(noteError.message);
      }
      await refresh();
    } catch(e) { toast.error(e instanceof Error ? e.message : 'Not saved. Try again.'); }
    finally {setPending(null);}
  }
  async function close() {
    if (!c || blocked || arrivalProgress(c.steps).done !== 4 || !c.four_steps_enabled) return;
    setPending('close');
    try {
      const {error} = await arrivalRpc.rpc('complete_arrival_check_steps', {_check_id: c.id});
      if (error) throw new Error(error.message);
      await refresh();
      toast.success(`Arrival check closed · ${c.home}`);
    } catch(e) {toast.error(e instanceof Error ? e.message : 'Not closed. Try again.');}
    finally {setPending(null);}
  }
  const heading = (key: ArrivalStep, title: string, extraDisabled = false) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
      <Checkbox checked={c.steps[key] === true} disabled={blocked || extraDisabled}
        onCheckedChange={v => void step(key, v === true)} aria-label={title}/>{title}
      {pending === key && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Saving"/>}
    </label>
  );
  return <div data-arrival-check={c.id} className="space-y-4">
    <div className="divide-y divide-border rounded-lg border border-border bg-card">
      <section className="p-4 sm:p-5">
        {heading('clean', '1. Last clean is closed and approved', !cleanReady || mirror.isPending || Boolean(mirror.error))}
        <div className="ml-7 space-y-2 text-sm">
          {mirror.isPending ? <p className="text-muted-foreground">Loading clean...</p> : mirror.error ? <p className="text-destructive">Breezeway work could not load. <Button variant="link" onClick={() => void mirror.refetch()}>Try again</Button></p> : clean ? <>
            <p className={cleanReady ? 'font-medium text-success' : 'font-medium text-warning'}>{clean.order.name || 'Clean'} {clean.approved && <Badge variant="outline" className="ml-2 border-success/30 text-success">Approved</Badge>}</p>
            {clean.order.finished_at && <p className="text-muted-foreground">Completed {arrivalDateTime(clean.order.finished_at).replace(/^Today/, 'today')}</p>}
            <a href={breezewayTaskLink(clean.order.breezeway_task_id, clean.order.report_url)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-primary hover:underline">Open Breezeway requirements <ExternalLink className="size-3.5"/></a>
            {!cleanReady && <p className="text-warning">{clean.done ? 'Clean done, not approved yet.' : 'Clean not done yet.'}</p>}
          </> : <>
            <p className="text-warning">No cleaning work order on record.</p>
            {noCleanOnRecord && <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox checked={c.steps['clean'] === true} disabled={blocked} onCheckedChange={v => void noCleanChecked(v === true)} aria-label="No clean on record. Checked."/>
              No clean on record. Checked.
            </label>}
          </>}
          {!cleanReady && !noCleanOnRecord && !done && (c.recheck_flag ? <Badge variant="outline" className="whitespace-normal border-warning/30 text-warning">Recheck reminder set · stays at top until approved</Badge> : <Button variant="outline" className="min-h-11" disabled={blocked} onClick={() => void step('clean', false, true)}>Remind me to recheck</Button>)}
          <p className="text-xs text-muted-foreground">Only the most recent cleaning work order shows here.</p>
        </div>
      </section>
      <section className="p-4 sm:p-5">
        {heading('lock', '2. Smart lock ready')}
        <div className="ml-7 space-y-2 text-sm">
          {c.lock_connected !== null && <Badge variant="outline" className={c.lock_connected ? 'border-success/30 text-success' : 'border-warning/30 text-warning'}>{c.lock_connected ? 'Connected' : 'Not connected'}</Badge>}
          <p className="text-muted-foreground">{c.lock_brand ? `${c.lock_brand}. ` : ''}Open the lock app and check it shows connected with good battery.</p>
          {propertyId && <Link to="/property/$propertyId" params={{propertyId}} search={{tab: 'profile'}} hash="hp-entry" className="inline-flex min-h-11 items-center text-primary hover:underline">View lock</Link>}
        </div>
      </section>
      <section className="p-4 sm:p-5">
        {heading('work_orders', '3. Open maintenance work orders reviewed', mirror.isPending || Boolean(mirror.error))}
        <div className="ml-7 space-y-2 text-sm">
          <p className="text-muted-foreground">Maintenance only: created in the last 30 days and not Finished in Breezeway. If one won't be done before check-in, confirm with the vendor or tell the guest.</p>
          {mirror.error ? <p className="text-destructive">Maintenance could not load.</p> : mirror.isPending ? <p className="text-muted-foreground">Loading maintenance...</p> : maintenance.shown.length === 0 ? <p className="text-success">No open maintenance in the last 30 days.</p> : maintenance.shown.map(order => {
            const informed = c.guest_informed.includes(arrivalGuestInformedKey(ticketId, order.breezeway_task_id));
            return <div key={order.breezeway_task_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3">
              <div><a href={breezewayTaskLink(order.breezeway_task_id, order.report_url)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline">{order.name || 'Work order'} <ExternalLink className="size-3.5"/></a>
                <p className="text-xs text-muted-foreground">created {arrivalDateTime(order.breezeway_created_at)} <span className="text-warning">· {order.status || 'No status'}</span></p></div>
              {informed ? <Badge variant="outline" className="border-success/30 text-success">Guest informed · noted</Badge> : <Button variant="outline" size="sm" className="min-h-11" disabled={blocked} onClick={() => void inform(order)}>Guest informed</Button>}
            </div>;
          })}
          {maintenance.leftOut && <p className="text-xs text-muted-foreground">{maintenance.leftOut}</p>}
        </div>
      </section>
      <section className="p-4 sm:p-5">
        {heading('details', '4. Check-in details sent to guest')}
        <div className="ml-7 space-y-2 text-sm">
          <p className="font-medium">Guidebook for this stay:</p>
          {guidebookUrl ? <div className="flex flex-wrap items-center gap-2">
            <a href={guidebookUrl} target="_blank" rel="noreferrer" className="min-w-0 break-all text-primary hover:underline">{guidebookUrl}</a>
            <Button variant="outline" className="min-h-11" onClick={() => void navigator.clipboard.writeText(guidebookUrl).then(() => toast.success('Guidebook link for this stay copied'), () => toast.error('Link could not copy.'))}><Copy className="size-4"/>Copy link</Button>
          </div> : <p className="text-muted-foreground">Guidebook link not saved for this home. {propertyId && <Link to="/property/$propertyId" params={{propertyId}} search={{tab: 'operations'}} className="inline-flex min-h-11 items-center text-primary hover:underline">Add it on the home page</Link>}</p>}
          <p className="text-xs text-muted-foreground">Pulled from Breezeway per stay. Send it in OwnerRez, then check this step.</p>
        </div>
      </section>
    </div>
    {done ? <Badge variant="outline" className="border-success/30 text-success">{c.status === 'complete' ? 'Closed' : 'Cancelled'}</Badge> : <>
      <Button className="min-h-11" disabled={blocked || arrivalProgress(c.steps).done !== 4 || !c.four_steps_enabled} onClick={() => void close()}>{pending === 'close' ? 'Closing...' : 'Close arrival check'}</Button>
      <p className="text-xs text-muted-foreground">Closes once all four steps are checked.</p>
    </>}
  </div>;
}
