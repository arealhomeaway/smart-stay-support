import { BreezewayAssigneePicker } from '@/components/operations/BreezewayAssigneePicker';
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Lock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useDemo } from '@/components/DemoProvider';
import { useRole } from '@/hooks/useRole';
import { useShellPageLabel } from '@/components/nav/ShellNav';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { formatPropertyLabel } from '@/lib/property-label';
import { saveGuestReviewAction } from '@/lib/record-routine.functions';
import { reviewTicketDescription } from '@/lib/guest-review-steps';
import { OperationsPriority } from '@/components/operations/TeamBQueue';
import { DEFAULT_TEAM_B_TYPE, TEAM_B_TICKET_TYPES, newTicketProblem, teamBTicketDue, teamBType } from '@/lib/team-b-new-ticket';
import { dueDateLabel } from '@/lib/ticket-due-date';
import { breezewayCreationOptions, createBreezewayOutboundTask } from '@/lib/breezeway-outbound.functions';
import { useTemplateInstructions } from '@/components/onboarding/useTemplateInstructions';

type Search = { review?: string; property?: string; description?: string };
const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined;

export const Route = createFileRoute('/_authenticated/team-b/new-ticket')({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    const review = uuid(s['review']); const property = uuid(s['property']);
    if (review) out.review = review; if (property) out.property = property;
    if (typeof s['description'] === 'string' && s['description'].trim()) out.description = s['description'].slice(0, 300);
    return out;
  },
  head: () => ({ meta: [
    { title: 'New ticket · Resolve Operations' },
    { name: 'description', content: 'Create a Team B ticket once, then track and hand it off in Resolve.' },
    { property: 'og:title', content: 'New ticket · Resolve Operations' },
    { property: 'og:description', content: 'Create a Team B ticket once, then track and hand it off in Resolve.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  component: NewTeamBTicketPage,
});

function NewTeamBTicketPage() {
  useShellPageLabel('New ticket');
  const search = Route.useSearch();
  const { demoMode, demoReady } = useDemo();
  const role = useRole();
  const navigate = useNavigate();
  const router = useRouter();
  const qc = useQueryClient();
  const optionsFn = useServerFn(breezewayCreationOptions);
  const sendFn = useServerFn(createBreezewayOutboundTask);
  const reviewAction = useServerFn(saveGuestReviewAction);
  const [propertyId, setPropertyId] = useState(search.property ?? '');
  const [typeKey, setTypeKey] = useState<string>(DEFAULT_TEAM_B_TYPE);
  const [description, setDescription] = useState(search.description ?? '');
  const [sendWorkOrder, setSendWorkOrder] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [templateId, setTemplateId] = useState('none');
  const [saving, setSaving] = useState(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [now] = useState(() => new Date());
  const type = teamBType(typeKey);
  const due = useMemo(() => teamBTicketDue(typeKey, now), [typeKey, now]);
  const [scheduledDate, setScheduledDate] = useState(due.dueOn);
  const instructions = useTemplateInstructions(templateId === 'none' ? null : Number(templateId), sendWorkOrder);
  const reviewContext = useQuery({ queryKey: ['new-ticket-review', search.review], enabled: Boolean(search.review) && demoReady,
    queryFn: async () => {
      if (!search.review) throw new Error('No review was selected.');
      const r = await supabase.from('guest_feedback').select('id, property_id, summary, is_demo, feedback_type')
        .eq('id', search.review).eq('is_demo', demoMode).eq('feedback_type', 'external_review').single();
      if (r.error) throw new Error('The guest review could not load.');
      return r.data;
    } });
  useEffect(() => {
    if (!reviewContext.data) return;
    setPropertyId(reviewContext.data.property_id ?? '');
    setDescription(reviewTicketDescription(reviewContext.data.summary ?? ''));
    setTypeKey('standard');
  }, [reviewContext.data]);

  const homes = useQuery({ queryKey: ['team-b-new-ticket-homes', demoMode], enabled: demoReady, queryFn: async () => {
    const r = await supabase.from('properties').select('id, name, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id, lifecycle_status')
      .eq('is_demo', demoMode).is('archived_at', null).neq('lifecycle_status', 'onboarding').limit(1000);
    if (r.error) throw r.error;
    return (r.data ?? []).map(p => ({ id: p.id, label: formatPropertyLabel(p).primary })).sort((a, b) => a.label.localeCompare(b.label));
  } });
  const options = useQuery({
    queryKey: ['breezeway-create-options'],
    queryFn: () => optionsFn({ data: undefined as never }),
    enabled: sendWorkOrder,
    staleTime: 10 * 60_000,
  });
  const vendors = options.data?.vendors ?? [];
  const people = options.data?.assignees ?? [];
  const templates = options.data?.templates ?? [];
  const back = () => search.review ? void navigate({ to: '/routines/guest-review/$reviewId', params: { reviewId: search.review } }) : router.history.back();

  async function create() {
    const problem = newTicketProblem({ propertyId, description, sendWorkOrder, vendorId: vendorId || (assigneeIds.length ? 'breezeway' : ''), scheduledDate });
    if (problem) { toast.error(problem); return; }
    if (!role.userId || role.readOnly || saving) return;
    if (search.review && (!reviewContext.data?.property_id || reviewContext.isError)) { toast.error('The guest review must load before creating its ticket.'); return; }
    if (sendWorkOrder && templateId !== 'none' && instructions.loading) return;
    const vendor = vendors.find(row => row.id === vendorId);
    if (sendWorkOrder && vendorId && !vendor) { toast.error('Choose a vendor for the work order'); return; }
    setSaving(true);
    let createdTicketId: string | null = null;
    try {
      const wt = await supabase.from('work_types').select('id, category, bucket, functional_role_code, playbook_id').eq('name', type.workType).eq('active', true).maybeSingle();
      if (wt.error || !wt.data) throw new Error('This ticket type is not set up. Ask an Admin.');
      const at = new Date().toISOString();
      let ticketId: string;
      if (search.review) {
        const linked = await reviewAction({ data: { reviewId: search.review, operation: 'guest_review_ticket', propertyId, description: description.trim() } });
        if (!linked.ticket_id) throw new Error('The review did not return its ticket.');
        ticketId = linked.ticket_id;
        createdTicketId = ticketId;
        void qc.invalidateQueries({ queryKey: ['guest-review', search.review] });
        void qc.invalidateQueries({ queryKey: ['operations-guest-reviews'] });
      } else {
      const ins = await supabase.from('tickets').insert({
        is_demo: demoMode, record_type: 'active_task', title: description.trim(), description: description.trim(),
        property_id: propertyId, work_type_id: wt.data.id, entry_kind: 'maintenance', category: wt.data.category ?? 'other',
        bucket: wt.data.bucket ?? null, functional_role_code: wt.data.functional_role_code ?? null, playbook_id: wt.data.playbook_id ?? null,
        maintenance_category: type.category, priority: type.priority, suggested_priority: type.priority, source_channel: 'internal',
        linked_feedback_id: search.review ?? null, reported_at: at, acknowledged_at: at,
        due_on: due.dueOn, due_locked: due.locked, ...(due.dueAt ? { due_at: due.dueAt } : {}),
        created_by: role.userId, record_owner: role.userId, accountable_owner: role.userId,
        assigned_to: role.userId, current_action_owner: role.userId, assignment_source: 'creator', status: 'open',
      } as never).select('id').single();
      if (ins.error) throw new Error(ins.error.code === '23505' ? 'A ticket already links to this review.' : 'Ticket not created. Try again.');
      createdTicketId = (ins.data as { id: string }).id;
      ticketId = createdTicketId;
      const history = await supabase.from('ticket_activity').insert({ ticket_id: ticketId, author_id: role.userId, kind: 'created', event_type: 'created', body: 'Ticket created.' });
      if (history.error) throw new Error('The ticket history could not be saved.');
      }
      void qc.invalidateQueries({ queryKey: ['operations-queue-tickets'] });

      if (sendWorkOrder && assigneeIds.length) {
        const result = await sendFn({ data: {
          sourceType: 'ticket', sourceId: ticketId, requestKey,
          title: description.trim(),
          description: templateId === 'none' ? description.trim() : instructions.text,
          department: 'maintenance', priority: type.priority === 'p1' ? 'urgent' : 'normal',
          scheduledDate, scheduledTime: null,
          templateId: templateId === 'none' ? null : Number(templateId),
          assigneeIds, vendorOrgId: vendor ? vendor.id : null,
        } });
        if (!result.ok) {
          if ('retryable' in result && result.retryable) setRequestKey(crypto.randomUUID());
          toast.error(`Ticket created. ${result.message}`);
          void navigate({ to: '/team-queue', search: { team: 'b', bTab: type.tab, bDue: 'all', ticket: ticketId, send: 'work-order' } });
          return;
        }
        toast.success(result.historySaved === false
          ? 'Ticket created and work order sent. The ticket history could not be saved.'
          : 'Ticket created and work order sent to Breezeway');
      } else {
        toast.success('Ticket created');
      }
      void navigate({ to: '/team-queue', search: { team: 'b', bTab: type.tab, bDue: 'all', ticket: ticketId } });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Ticket not created. Try again.';
      toast.error(createdTicketId ? `Ticket created. ${message}` : message);
      if (createdTicketId) {
        void qc.invalidateQueries({ queryKey: ['operations-queue-tickets'] });
        void navigate({ to: '/team-queue', search: { team: 'b', bTab: type.tab, bDue: 'all', ticket: createdTicketId, ...(sendWorkOrder ? { send: 'work-order' } : {}) } });
      }
    } finally { setSaving(false); }
  }

  return <div className="mx-auto max-w-2xl space-y-5">
    <header><p className="mb-1 text-xs font-semibold text-muted-foreground">Create once, track and hand off in Resolve</p><h1 className="text-2xl font-bold">New ticket</h1></header>
    {search.review && <Badge className="border-transparent bg-success/15 text-success">From a guest review. The ticket links back to it.</Badge>}
    <section className="space-y-5 rounded-xl border border-border bg-card p-5">
      <div className="space-y-2"><Label htmlFor="nt-property">Property</Label>
        <select id="nt-property" disabled={Boolean(search.review)} className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={propertyId} onChange={e => setPropertyId(e.target.value)}>
          <option value="">{homes.isLoading ? 'Loading homes...' : 'Choose a property'}</option>
          {(homes.data ?? []).map(h => <option key={h.id} value={h.id}>{h.label}</option>)}
        </select></div>
      <div className="space-y-2"><Label htmlFor="nt-type">Ticket type</Label>
        <select id="nt-type" disabled={Boolean(search.review)} className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={typeKey} onChange={e => setTypeKey(e.target.value)}>
          {TEAM_B_TICKET_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select></div>
      <div className="space-y-2"><Label htmlFor="nt-desc">Description</Label>
        <Input id="nt-desc" className="min-h-11" value={description} onChange={e => setDescription(e.target.value)} placeholder="Scheduled pest control" maxLength={300} />
        <p className="text-xs text-muted-foreground">Skip the address. It fills in from the property.</p></div>
      <div className="flex flex-wrap items-center gap-2 text-sm" aria-label="Summary">
        <OperationsPriority priority={type.priority} />
        <span>Due: {dueDateLabel(due.dueOn, now)}{type.dueHour ? ' 4:00 PM' : ''}</span>
        {due.locked ? <Badge variant="outline" className="border-transparent bg-ops-warning text-ops-warning-foreground"><Lock className="mr-1 size-3" />Locked by guest-ready standard</Badge> : <Badge variant="outline">Team can change the date</Badge>}
        <span className="text-muted-foreground">Routes to Team B queue, owned by you</span>
      </div>
      <div className="space-y-4">
        <label className="flex min-h-11 items-center gap-3 text-sm"><Checkbox disabled={role.readOnly} checked={sendWorkOrder} onCheckedChange={checked => setSendWorkOrder(checked === true)} />Send Breezeway work order now</label>
        {sendWorkOrder && <div className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><BreezewayAssigneePicker vendors={vendors} people={people} loading={options.isLoading}
            value={{ vendorOrgId: vendorId, assigneeIds }}
            onChange={next => { setVendorId(next.vendorOrgId); setAssigneeIds(next.assigneeIds); }} /></div>
          <div className="space-y-2"><Label htmlFor="nt-template">Template</Label>
            <select id="nt-template" className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={templateId} onChange={e => setTemplateId(e.target.value)}>
              <option value="none">No template</option>
              {templates.map(template => <option key={template.id} value={String(template.id)}>{template.name}</option>)}
            </select>
          </div>
          <div className="space-y-2"><Label htmlFor="nt-work-date">Date (required)</Label>
            <Input id="nt-work-date" type="date" className="min-h-11" value={scheduledDate} onChange={e => setScheduledDate(e.target.value)} />
          </div>
          {instructions.hint ? <p className="text-xs text-muted-foreground sm:col-span-2">{instructions.hint}</p> : null}
        </div>}
      </div>
      <div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={saving || role.readOnly || (sendWorkOrder && instructions.loading)} onClick={() => void create()}>{saving ? (sendWorkOrder ? 'Creating and sending...' : 'Creating...') : 'Create ticket'}</Button><Button variant="outline" className="min-h-11" onClick={back}>Cancel</Button></div>
    </section>
  </div>;
}
