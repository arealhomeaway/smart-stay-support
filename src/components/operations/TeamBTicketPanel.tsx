import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useRole } from '@/hooks/useRole';
import { useStaffDirectory } from '@/hooks/useTeam';
import { useGuestReadyStandards } from '@/hooks/useGuestReadyStandards';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { TablePill } from '@/components/queue/TicketTable';
import { TicketDueDate } from '@/components/tickets/TicketDueDate';
import { OperationsPriority, OperationsSource } from './TeamBQueue';
import { formatPropertyLabel } from '@/lib/property-label';
import { currentOwnerId } from '@/lib/matters';
import { canChangeLockedDue, standardFor } from '@/lib/guest-ready-standards';
import { setTicketStatusFn } from '@/lib/ticket-lifecycle.functions';
import { statusPillLabel } from '@/lib/ticket-table';
import { teamBTab, TEAM_B_TAB_LABELS } from '@/lib/team-b-view';
import type { OperationsQueueRow } from '@/lib/operations-queue';

const CLOSED = ['resolved', 'closed'];
type PanelTicket = {
  id: string; title: string | null; description: string | null; status: string; priority: string;
  due_on: string | null; due_locked: boolean | null; reported_at: string | null; created_at: string;
  external_source: string | null; source_channel: string | null; functional_role_code: string | null;
  work_type_id: string | null; maintenance_category: string | null; category: string | null;
  assigned_to: string | null; current_action_owner: string | null; record_owner: string | null; accountable_owner: string | null;
  properties: Parameters<typeof formatPropertyLabel>[0];
  work_types: { name: string | null; functional_role_code: string | null } | null;
};
const when = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone:'America/Chicago', month:'short', day:'numeric', hour:'numeric', minute:'2-digit' }).format(new Date(iso));
const day = (iso: string | null | undefined) => iso ? new Intl.DateTimeFormat('en-US', { timeZone:'America/Chicago', month:'short', day:'numeric' }).format(new Date(iso)) : 'Not set';

/** Team B ticket panel (Operations spec, Ticket panel). Canonical writes only. */
export function TeamBTicketPanel({ ticketId, rollup, onClose, onChanged }: { ticketId: string; rollup?: OperationsQueueRow[] | undefined; onClose: () => void; onChanged: () => void | Promise<unknown> }) {
  const role = useRole();
  const qc = useQueryClient();
  const staff = useStaffDirectory();
  const guestReady = useGuestReadyStandards();
  const setStatus = useServerFn(setTicketStatusFn);
  const [update, setUpdate] = useState('');
  const [busy, setBusy] = useState(false);
  const [woOpen, setWoOpen] = useState(false);
  const [vendor, setVendor] = useState('');
  const key = ['team-b-ticket-panel', ticketId];
  const q = useQuery({ queryKey: key, queryFn: async () => {
    const [t, a] = await Promise.all([
      supabase.from('tickets').select('*, properties(name, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id), work_types(name, functional_role_code)').eq('id', ticketId).maybeSingle(),
      supabase.from('ticket_activity').select('id, author_id, body, created_at, kind, channel').eq('ticket_id', ticketId).order('created_at', { ascending: false }).limit(200),
    ]);
    if (t.error || !t.data) throw new Error('This ticket could not load.');
    return { ticket: t.data as unknown as PanelTicket, activity: a.data ?? [] };
  } });
  const vendors = useQuery({ queryKey: ['team-b-vendors'], enabled: woOpen, staleTime: 300_000, queryFn: async () => {
    const r = await supabase.from('vendor_orgs').select('id, display_name').order('display_name').limit(1000);
    if (r.error) throw r.error; return r.data ?? [];
  } });
  const people = new Map((staff.data ?? []).map(p => [p.id, p]));
  const first = (id: string | null | undefined) => id ? people.get(id)?.full_name?.trim().split(/\s+/)[0] || 'Team member' : 'Unclaimed';
  const full = (id: string | null | undefined) => id ? people.get(id)?.full_name?.trim() || 'Team member' : 'Breezeway sync';
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: key }), onChanged()]); };

  const shell = (body: React.ReactNode, title = 'Ticket') => <aside aria-label="Ticket panel" className="space-y-4 border-border bg-card p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:border-l">
    {body ?? <div className="flex items-start justify-between gap-2"><p className="font-semibold">{title}</p><Button size="icon" variant="ghost" aria-label="Close ticket panel" className="min-h-11 min-w-11" onClick={onClose}><X className="size-4" /></Button></div>}
  </aside>;
  if (q.isLoading) return shell(null, 'Loading ticket...');
  if (q.error || !q.data) return shell(null, 'This ticket could not load.');
  const t = q.data.ticket;
  const owner = currentOwnerId(t as never);
  const closed = CLOSED.includes(String(t.status));
  const tab = teamBTab(t as never);
  const isMaint = tab === 'maintenance' || tab === 'reported';
  const workTypeName: string | null = t.work_types?.name ?? null;
  const lockNote = standardFor(guestReady.data?.rows ?? [], { workTypeName, workTypeId: t.work_type_id ?? null, priority: t.priority })?.lockNote ?? null;
  const address = formatPropertyLabel(t.properties).primary;
  const typeLabel = tab === 'reported' || tab === 'maintenance' ? 'Maintenance' : TEAM_B_TAB_LABELS[tab].replace(/reviews$/, 'review');
  const source = t.external_source === 'breezeway' || t.source_channel === 'breezeway' ? 'Breezeway' : 'Manual';

  async function run(fn: () => Promise<void>) { setBusy(true); try { await fn(); await refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Not saved. Try again.'); } finally { setBusy(false); } }
  const addUpdate = () => run(async () => {
    if (!update.trim()) { toast.error('Type an update first'); return; }
    const r = await supabase.from('ticket_activity').insert({ ticket_id: ticketId, author_id: role.userId, kind: 'note', event_type: 'note', body: update.trim() });
    if (r.error) throw new Error('Update not saved. Try again.');
    setUpdate('');
  });
  const handOff = () => run(async () => {
    const r = await (supabase as unknown as { rpc: (n: string, a: object) => Promise<{ data: { user_id: string | null }[] | null; error: unknown }> })
      .rpc('ticket_route_at', { _role_code: t.functional_role_code ?? t.work_types?.functional_role_code ?? 'po_day', _work_type_id: t.work_type_id ?? null });
    const next = r.data?.[0]?.user_id ?? null;
    if (r.error || !next || next === role.userId) { toast.error("No one else is on Team B's schedule right now."); return; }
    const u = await supabase.from('tickets').update({ assigned_to: next, current_action_owner: next, assignment_source: 'shift_handoff' } as never).eq('id', ticketId).select('id');
    if (u.error || !u.data?.length) throw new Error('Not handed off. Try again.');
    await supabase.from('ticket_activity').insert({ ticket_id: ticketId, author_id: role.userId, kind: 'assignment', event_type: 'assigned', body: `Handed off to ${first(next)}, next on Team B.` });
    toast.success(`Handed off to ${first(next)}`);
  });
  const closeOrReopen = () => run(async () => {
    if (closed) {
      await setStatus({ data: { ticketId, status: 'open' } });
      await supabase.from('ticket_activity').insert({ ticket_id: ticketId, author_id: role.userId, kind: 'note', event_type: 'note', body: 'Ticket reopened.' });
      toast.success('Ticket reopened');
    } else {
      for (const issue of rollup ?? []) if (issue.recordId !== ticketId) await setStatus({ data: { ticketId: issue.recordId, status: 'resolved' } });
      await setStatus({ data: { ticketId, status: 'resolved' } });
      toast.success('Ticket closed');
    }
  });
  const resolveIssue = (id: string) => run(async () => { await setStatus({ data: { ticketId: id, status: 'resolved' } }); toast.success('Marked resolved'); });

  return <aside aria-label="Ticket panel" className="space-y-4 border-border bg-card p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:border-l">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
      <div className="min-w-0"><h2 className="break-words text-lg font-semibold">{t.title || t.description || 'Ticket'}</h2><p className="break-words text-sm text-muted-foreground">{address}</p></div>
      <Button size="icon" variant="ghost" aria-label="Close ticket panel" className="min-h-11 min-w-11 shrink-0" onClick={onClose}><X className="size-4" /></Button>
    </div>
    <div className="flex flex-wrap gap-2"><OperationsPriority priority={t.priority} /><TablePill>{typeLabel}</TablePill><OperationsSource label={source} /><TablePill>{statusPillLabel(t as never)}</TablePill></div>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      <dt className="text-muted-foreground">Owner</dt><dd className="font-medium">{first(owner)}</dd>
      <dt className="text-muted-foreground">Due</dt><dd><TicketDueDate ticketId={ticketId} dueOn={t.due_on ?? null} status={String(t.status)} canEdit={!role.readOnly && !closed} locked={Boolean(t.due_locked)} lockNote={lockNote} canChangeLocked={canChangeLockedDue(role.roles, role.access.seats)} onChanged={refresh} /></dd>
      <dt className="text-muted-foreground">Reported</dt><dd>{day(t.reported_at ?? t.created_at)}</dd>
      <dt className="text-muted-foreground">Playbook</dt><dd><Link to="/playbooks" className="font-medium text-primary hover:underline">How to work this ticket</Link></dd>
    </dl>
    {rollup && rollup.length > 0 && <section className="space-y-2 rounded-lg border border-border p-3" aria-label="Reported issues in this ticket">
      <h3 className="font-semibold">Reported issues in this ticket</h3>
      <p className="text-xs text-muted-foreground">Every open Breezeway reported issue at this property rolls up here. One work order can cover all of them.</p>
      <ul className="space-y-2">{rollup.map(i => <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><span className="flex min-w-0 items-center gap-2"><OperationsPriority priority={i.priority} /><span className="break-words text-sm">{i.title}</span></span><Button size="sm" variant="outline" className="min-h-11" disabled={busy || role.readOnly} onClick={() => void resolveIssue(i.recordId)}>Mark resolved</Button></li>)}</ul>
    </section>}
    <div className="flex flex-wrap gap-2">
      {isMaint && !closed && <Button className="min-h-11" disabled={role.readOnly} onClick={() => setWoOpen(true)}>Send Breezeway Work Order</Button>}
      {owner === role.userId && !closed && <Button variant="outline" className="min-h-11" disabled={busy || role.readOnly} onClick={() => void handOff()}>Hand off</Button>}
      <Button variant="outline" className="min-h-11" disabled={busy || role.readOnly} onClick={() => void closeOrReopen()}>{closed ? 'Reopen ticket' : 'Close ticket'}</Button>
    </div>
    {woOpen && <section className="space-y-3 rounded-lg border border-border p-3" aria-label="New Breezeway work order">
      <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">New Breezeway work order</h3><Button size="icon" variant="ghost" aria-label="Close work order box" className="min-h-11 min-w-11" onClick={() => setWoOpen(false)}><X className="size-4" /></Button></div>
      <div className="space-y-1"><Label htmlFor="wo-vendor">Vendor</Label><select id="wo-vendor" className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={vendor} onChange={e => setVendor(e.target.value)}><option value="">Choose a vendor</option>{(vendors.data ?? []).map(v => <option key={v.id} value={v.id}>{v.display_name}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="wo-template">Template</Label><select id="wo-template" disabled className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"><option>Templates load from Breezeway once sending is on</option></select></div>
      <Button className="min-h-11" onClick={() => { if (!vendor) { toast.error('Choose a vendor first'); return; } toast.error('Sending to Breezeway from here is off for now.'); }}>Send to Breezeway</Button>
      <p className="text-xs text-muted-foreground">Sending to Breezeway from here is off for now.</p>
    </section>}
    <section className="space-y-2"><Label htmlFor="panel-update">Add an update</Label><Textarea id="panel-update" value={update} onChange={e => setUpdate(e.target.value)} placeholder="What happened, what's next" /><Button className="min-h-11" disabled={busy || role.readOnly} onClick={() => void addUpdate()}>Add update</Button></section>
    <section className="space-y-3"><h3 className="text-sm font-semibold">Updates · newest first</h3>
      {q.data.activity.length === 0 ? <p className="text-sm text-muted-foreground">No updates yet.</p> : <ul className="space-y-3">{q.data.activity.map(a => <li key={a.id} className="text-sm"><p><span className="font-semibold">{a.author_id ? full(a.author_id) : (a.channel === 'breezeway' || t.external_source === 'breezeway' ? 'Breezeway sync' : 'Resolve')}</span><span className="text-muted-foreground"> · {when(a.created_at)}</span></p><p className="whitespace-pre-wrap break-words text-muted-foreground">{a.body}</p></li>)}</ul>}
    </section>
  </aside>;
}
