import { useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Lock, Pencil, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useRole } from '@/hooks/useRole';
import { useStaffDirectory } from '@/hooks/useTeam';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { TicketTable, TablePill, type TicketTableColumn } from '@/components/queue/TicketTable';
import { RoutineDrawer, type RoutineRow } from '@/components/routines/RoutineDrawer';
import { DepartureReviewSheet } from '@/components/departure/DepartureReviewQueue';
import { QueueOpenLogger } from '@/components/scorecard/QueueOpenLogger';
import { useOperationsQueue } from './useOperationsQueue';
import { takeUnownedTicket } from './take-unowned-ticket';
import { operationsQueueView, type OperationsQueueRow } from '@/lib/operations-queue';
import { TEAM_B_TAB_ROW, TEAM_B_TAB_LABELS, TEAM_B_DUE, TEAM_B_DUE_LABELS, parseTeamBTab, parseTeamBDue, centralDate } from '@/lib/team-b-view';
import { reportedShort, statusPillLabel } from '@/lib/ticket-table';
import { priorityMeta } from '@/lib/tickets';
import { dueDateLabel } from '@/lib/ticket-due-date';
import { setTicketStatusFn } from '@/lib/ticket-lifecycle.functions';
import { TeamBTicketPanel } from './TeamBTicketPanel';
import { TEAM_A_TABS, TEAM_A_TAB_LABELS, TEAM_A_TYPE_LABELS, TEAM_A_HINTS, parseTeamATab, type TeamATab } from '@/lib/team-a-view';
import { OvernightDirectBookings } from './OvernightDirectBookings';
import { useTicketDrawer } from '@/components/nav/TicketDrawer';
import { useDemo } from '@/components/DemoProvider';
import type { QueueTab } from '@/lib/operations-queue';

const HINTS: Record<string, string> = {
  ...TEAM_A_HINTS,
  maintenance: 'Tickets the team created, including ones from guest reviews and email.',
  reported: 'Issues reported in Breezeway, rolled up to one ticket per property.',
  cleaning: 'Cleans scheduled today. Due before 4:00 PM, locked.',
  inspection: 'Inspections from Breezeway. Open one to review the full checklist and photos.',
  lawn: 'Reviews only. Team sets the due date.',
  old: 'Reviews for work that finished more than 14 days ago. You can still open and finish one.',
};
export function OperationsPriority({ priority }: { priority: string }) {
  return <TablePill className={priority === 'p1' ? 'border-transparent bg-ops-urgent text-ops-urgent-foreground' : priority === 'p2' ? 'border-transparent bg-ops-info text-ops-info-foreground' : 'border-transparent bg-ops-neutral text-ops-neutral-foreground'}>{priorityMeta(priority).short}</TablePill>;
}
export function OperationsSource({ label }: { label: string }) {
  return <TablePill className={label === 'Manual' ? 'border-transparent bg-ops-manual text-ops-manual-foreground' : 'border-transparent bg-ops-source text-ops-source-foreground'}>{label}</TablePill>;
}
export function OperationsDue({ row, now }: { row: OperationsQueueRow; now: Date }) {
  const date = row.due_on ? dueDateLabel(row.due_on, now) : 'Not set';
  const time = row.due_locked && row.tab === 'cleaning' ? '4:00 PM' : row.due_at && centralDate(new Date(row.due_at)) === row.due_on ? new Intl.DateTimeFormat('en-US', { timeZone:'America/Chicago', hour:'numeric',minute:'2-digit' }).format(new Date(row.due_at)) : '';
  return <span className="inline-flex items-center gap-1.5 text-xs">{date}{time ? ` ${time}` : ''}{row.due_locked && <Lock className="size-3 shrink-0 text-ops-warning-foreground" aria-label="Locked due date" />}</span>;
}
/** One queue page for both teams (Ops Fix 3). Team A shows its own tickets by type; Team B is unchanged. */
export function TeamBQueue({ team = 'b' }: { team?: 'a' | 'b' } = {}) {
  const teamA = team === 'a';
  const drawer = useTicketDrawer();
  const { demoMode } = useDemo();
  const role = useRole();
  const staff = useStaffDirectory();
  const params = useSearch({ strict:false }) as Record<string,unknown>;
  const navigate = useNavigate();
  const tab: QueueTab = teamA ? parseTeamATab(params['aTab']) : parseTeamBTab(params['bTab']); const due = parseTeamBDue(params['bDue']);
  const tabKey = teamA ? 'aTab' : 'bTab';
  const tabRow: readonly QueueTab[] = teamA ? TEAM_A_TABS : TEAM_B_TAB_ROW;
  const tabLabel = (key: QueueTab) => teamA ? TEAM_A_TAB_LABELS[key as TeamATab] : TEAM_B_TAB_LABELS[key as keyof typeof TEAM_B_TAB_LABELS];
  const teamName = teamA ? 'Team A' : 'Team B';
  const queue = useOperationsQueue({ closed: due === 'closed', team });
  const [now] = useState(() => new Date());
  const [active, setActive] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<OperationsQueueRow | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [departure, setDeparture] = useState<string | null>(null);
  const [routine, setRoutine] = useState<RoutineRow | null>(null);
  const closeTicket = useServerFn(setTicketStatusFn);
  const view = operationsQueueView(queue.rows, tab, due, now, teamA ? TEAM_A_TABS : undefined);
  const countOf = (key: QueueTab) => (view.counts as Record<string, number>)[key] ?? 0;
  const reviewCountOf = (key: QueueTab) => (view.reviewCounts as Record<string, number>)[key] ?? 0;
  const canCloseOld = !role.readOnly && Boolean(role.isSupervisor || role.seats?.opsSupervisor || role.seats?.opsDirector);
  const [closeAllOpen, setCloseAllOpen] = useState(false);
  const [closeAllReason, setCloseAllReason] = useState('');
  async function closeAllOld() {
    setBusy('old');
    const ids = view.rows.filter(r => r.source === 'routine').map(r => r.recordId);
    const r = await (supabase as unknown as { rpc: (n: string, a: unknown) => Promise<{ data: unknown; error: { message: string } | null }> })
      .rpc('close_old_backlog_reviews', { _ids: ids, _reason: closeAllReason.trim() });
    setBusy(null);
    if (r.error) { toast.error(/function|schema cache/i.test(r.error.message) ? 'Not ready yet.' : r.error.message); return; }
    toast.success(`Closed ${Number(r.data ?? 0)} as reviewed late`); setCloseAllOpen(false); await queue.refetch();
  }
  const people = new Map((staff.data ?? []).map(p => [p.id,p]));
  const ownerName = (id: string | null) => id ? people.get(id)?.full_name?.trim().split(/\s+/)[0] || 'Team member' : 'Unclaimed';
  const openTicket = !teamA && typeof params['ticket'] === 'string' ? params['ticket'] : null;
  const openWorkOrder = params['send'] === 'work-order';
  const setFilter = (patch: Record<string,string>) => void navigate({ to: '/team-queue', search: { team, [tabKey]:tab, bDue:due, ...(openTicket ? { ticket:openTicket } : {}), ...patch } });
  // Team A opens the ticket itself in the shell panel; Team B keeps its own side panel.
  const setPanel = (id: string | null) => teamA ? (id ? (drawer ? drawer.openTicket(id) : void navigate({ to: '/tickets/$ticketId', params: { ticketId: id } })) : undefined) : void navigate({ to: '/team-queue', search: { team:'b', bTab:tab, bDue:due, ...(id ? { ticket:id } : {}) } });
  async function claim(row: OperationsQueueRow) {
    if (!role.userId || !row.ticket || role.readOnly) return;
    setBusy(row.id);
    try {
      if (!await takeUnownedTicket(row.ticket,role.userId)) throw new Error('Someone already claimed it.');
      toast.success(`Claimed: ${row.title} · ${row.property}`);
      await queue.refetch();
    } catch(e) { toast.error(e instanceof Error ? e.message : 'Not claimed. Try again.'); }
    finally { setBusy(null); }
  }
  async function saveNote() {
    if (!note.trim()) { toast.error('Type a note first'); return; }
    if (!noteFor || !role.userId || role.readOnly) return;
    setBusy(noteFor.id);
    const r = await supabase.from('ticket_activity').insert({ ticket_id: noteFor.recordId, author_id: role.userId, kind:'note', event_type:'note', body:note.trim() });
    setBusy(null);
    if (r.error) { toast.error('Not saved. Try again.'); return; }
    toast.success(`Note added · ${noteFor.title}`); setNoteFor(null); setNote('');
  }
  async function resolveIssue(row: OperationsQueueRow) {
    setBusy(row.id);
    try { const r = await closeTicket({ data:{ ticketId:row.recordId,status:'resolved' } }); if (!r.ok) { toast.error(r.message); return; } toast.success(`Marked resolved · ${row.title}`); await queue.refetch(); }
    catch(e) { toast.error(e instanceof Error ? e.message : 'Not closed. Try again.'); }
    finally { setBusy(null); }
  }
  const openReview = (row: OperationsQueueRow) => {
    setActive(row.id);
    if (row.source === 'departure') setDeparture(row.recordId);
    else setRoutine(queue.routines?.get(row.recordId) ?? null);
  };
  const description = (row: OperationsQueueRow) => <div className="space-y-1">
    {row.source === 'ticket' ? <Button variant="link" className="h-auto min-h-11 w-full justify-start whitespace-normal px-0 py-1 text-left font-semibold" onClick={() => { setActive(row.id); setPanel(row.recordId); }}>{row.title}</Button> : <Button variant="link" className="h-auto min-h-11 w-full justify-start whitespace-normal px-0 py-1 text-left font-semibold" onClick={() => openReview(row)}>{row.title}</Button>}
    <OperationsSource label={row.rollup ? 'Breezeway reported issues' : row.sourceLabel} />
    {row.rollup && <><Button variant="link" className="min-h-11 px-0 text-sm" onClick={() => setExpanded(expanded === row.id ? null : row.id)} aria-expanded={expanded === row.id}>{expanded === row.id ? 'Hide issues' : 'Show issues'}</Button>
      {expanded === row.id && <ul className="space-y-2 border-l-2 border-border pl-3">{row.rollup.map(issue => <li key={issue.id} className="space-y-1"><div className="flex items-center gap-2"><OperationsPriority priority={issue.priority} /><span className="break-words font-medium">{issue.title}</span></div><div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>Due <OperationsDue row={issue} now={now} /></span><Button variant="outline" size="sm" className="min-h-11" disabled={role.readOnly || busy !== null} onClick={() => void resolveIssue(issue)}>Mark resolved</Button></div></li>)}</ul>}
    </>}
  </div>;
  const columns: TicketTableColumn<OperationsQueueRow>[] = [
    { key:'description',header:'Description',track:'minmax(220px,2fr)',cell:description },
    { key:'property',header:'Property',track:'minmax(150px,1.3fr)',cell:r => <span className="break-words">{r.property}</span> },
    { key:'priority',header:'Priority',track:'64px',cell:r => <OperationsPriority priority={r.priority} /> },
    { key:'type',header:'Ticket type',track:'100px',cell:r => teamA ? TEAM_A_TYPE_LABELS[r.tab as TeamATab] : r.tab === 'reported' ? 'Maintenance' : r.tab === 'maintenance' ? 'Maintenance' : tabLabel(r.tab).replace(/reviews$/,'review') },
    { key:'owner',header:'Owner',track:'90px',cell:r => <span className={r.owner ? 'font-medium' : 'text-muted-foreground'}>{ownerName(r.owner)}</span> },
    { key:'status',header:'Status',track:'100px',cell:r => r.rollup ? `${r.rollup.length} open` : r.source === 'ticket' ? statusPillLabel(r.ticket ?? r) : r.status === 'closed' ? 'Closed' : 'Ready to review' },
    { key:'due',header:'Due',track:'108px',cell:r => <OperationsDue row={r} now={now} /> },
    { key:'reported',header:'Reported',track:'76px',cell:r => <span className="text-xs text-muted-foreground">{reportedShort(r.reported_at,now)}</span> },
    { key:'actions',header:'',track:'108px',cell:r => <div className="flex items-center justify-end gap-1">{r.source === 'ticket' && <><Button size="icon" variant="ghost" aria-label={`Add quick note: ${r.title}`} title="Add quick note" className="min-h-11 min-w-11" disabled={role.readOnly} onClick={() => { setNoteFor(r);setNote(''); }}><Pencil className="size-4" /></Button>{!r.owner && !['closed','resolved'].includes(r.status) && <Button variant="outline" size="sm" className="min-h-11" disabled={role.readOnly || busy !== null} onClick={() => void claim(r)}>Claim</Button>}</>}</div> },
  ];
  const workTable = (rows: OperationsQueueRow[], testId: string) => <TicketTable flat label={`${teamName} Queue`} testId={testId} minWidth={1190} columns={columns} groups={[{ key:'work',header:null,label:'Work',rows,empty:'Nothing here for this filter.' }]} rowKey={r=>r.id} renderRow={(r,props,children)=><div {...props} className={`${props.className} ${active === r.id || (openTicket && r.recordId === openTicket) ? 'bg-ops-selected' : ''}`}>{children}</div>} />;
  return <div className="space-y-5" data-testid={teamA ? 'operations-team-a-queue' : 'operations-team-b-queue'}>
    <QueueOpenLogger source="team_queue" />
    {teamA && role.can('direct_bookings_work') && <OvernightDirectBookings demoMode={demoMode} />}
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase text-muted-foreground">{teamName}</p><h1 className="mt-1 text-3xl font-bold">Queue</h1></div><div className="flex flex-wrap items-center gap-3"><div className="rounded-lg border border-border bg-card px-5 py-2 text-right" data-testid="open-ticket-count"><p className="text-2xl font-bold tabular-nums">{queue.loading ? '…' : queue.openTicketCount}</p><p className="text-xs text-muted-foreground">Open tickets</p></div><Button asChild className="min-h-11"><Link to="/new-ticket" search={teamA ? { type: 'guest_complaint' } : {}}><Plus className="size-4" />New ticket</Link></Button></div></header>
    <nav aria-label={`${teamName} work`} className="flex max-w-full overflow-x-auto border-b border-border">{tabRow.map(key => <Button key={key} variant="ghost" className={`min-h-11 shrink-0 rounded-none border-b-2 px-4 ${tab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`} aria-current={tab === key ? 'page' : undefined} onClick={() => setFilter({ [tabKey]:key })}>{tabLabel(key)}{key !== 'old' && <><span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">{queue.loading ? '…' : countOf(key)} {countOf(key) === 1 ? 'ticket' : 'tickets'}</span>{queue.reviewsLoading ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground" aria-label="Counting reviews">…</span> : reviewCountOf(key) > 0 && <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">{reviewCountOf(key)} {reviewCountOf(key) === 1 ? 'review' : 'reviews'}</span>}</>}</Button>)}</nav>
    <div className="flex flex-wrap items-center gap-3"><div className="flex flex-wrap gap-2" aria-label="Due filters">{TEAM_B_DUE.map(key => <Button key={key} variant="outline" aria-pressed={due === key} className={`min-h-11 rounded-full ${due === key ? 'border-foreground bg-foreground text-background hover:bg-foreground hover:text-background' : ''}`} onClick={() => setFilter({ bDue:key })}>{TEAM_B_DUE_LABELS[key]}</Button>)}</div><p className="text-sm text-muted-foreground">{HINTS[tab]}</p></div>
    {tab === 'old' && canCloseOld && view.rows.length > 0 && <section className="space-y-2 rounded-xl border border-border bg-card p-4" aria-label="Close all as reviewed late">
      {!closeAllOpen ? <Button variant="outline" className="min-h-11" onClick={() => { setCloseAllOpen(true); setCloseAllReason(''); }}>Close all as reviewed late</Button> : <>
        <label className="block text-sm font-medium" htmlFor="old-backlog-reason">Reason</label>
        <Textarea id="old-backlog-reason" value={closeAllReason} onChange={e => setCloseAllReason(e.target.value)} placeholder="Work finished long ago. Checked in Breezeway." />
        <div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={closeAllReason.trim().length < 3 || busy !== null} onClick={() => void closeAllOld()}>Close all {view.rows.length}</Button><Button variant="outline" className="min-h-11" onClick={() => setCloseAllOpen(false)}>Cancel</Button></div>
      </>}
    </section>}
    {noteFor && <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-label="Quick note"><div className="flex items-start justify-between gap-2"><h2 className="font-semibold">Quick note on {noteFor.title} · {noteFor.property}</h2><Button variant="ghost" size="icon" aria-label="Close quick note" onClick={() => setNoteFor(null)}><X className="size-4" /></Button></div><Textarea value={note} onChange={e => setNote(e.target.value)} aria-label="Quick note" placeholder="Called vendor, ETA 3 PM" /><div className="flex gap-2"><Button className="min-h-11" disabled={busy !== null} onClick={() => void saveNote()}>Save note</Button><Button variant="outline" className="min-h-11" onClick={() => setNoteFor(null)}>Cancel</Button></div></section>}
    <div className={openTicket ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]' : ''}><div className="min-w-0">
    {queue.error ? <div role="alert" className="space-y-2 border border-border p-4"><p>The queue could not be loaded.</p><Button variant="outline" onClick={() => void queue.refetch()}>Try again</Button></div> : queue.loading ? <p role="status" className="py-8 text-muted-foreground">Loading work...</p> : <div className="space-y-5">
      {tab !== 'old' && <section aria-label="Tickets" className="space-y-2"><h2 className="text-sm font-semibold">Tickets <span className="text-muted-foreground">{countOf(tab)}</span></h2>{workTable(view.ticketRows, 'team-b-table')}</section>}
      {queue.reviewsLoading && <p role="status" className="text-sm text-muted-foreground">Loading reviews...</p>}
      {view.reviewRows.length > 0 && <section aria-label="Reviews" className="space-y-2"><h2 className="text-sm font-semibold">Reviews <span className="text-muted-foreground">{view.reviewRows.length}</span></h2>{workTable(view.reviewRows, 'team-b-reviews-table')}</section>}
      {tab === 'old' && view.reviewRows.length === 0 && workTable([], 'team-b-table')}
    </div>}
    </div>{openTicket && <TeamBTicketPanel key={openTicket} ticketId={openTicket} rollup={view.rows.find(r => r.recordId === openTicket)?.rollup} initialWorkOrderOpen={openWorkOrder} onClose={() => { setActive(null); setPanel(null); }} onChanged={() => queue.refetch()} />}</div>
    <DepartureReviewSheet reviewId={departure} onClose={() => { setDeparture(null);void queue.refetch(); }} />
    <RoutineDrawer row={routine} open={Boolean(routine)} onOpenChange={open => { if(!open){setRoutine(null);void queue.refetch();} }} />
  </div>;
}
