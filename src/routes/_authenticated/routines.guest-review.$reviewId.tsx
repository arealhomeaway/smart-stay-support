import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { saveGuestReviewAction } from '@/lib/record-routine.functions';
import { toast } from 'sonner';
import { ExternalLink } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useDemo } from '@/components/DemoProvider';
import { useRole } from '@/hooks/useRole';
import { useShellPageLabel } from '@/components/nav/ShellNav';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { formatPropertyLabel } from '@/lib/property-label';
import { reviewCheckKey } from '@/lib/record-routine';
import { canCloseReview, reviewStepsFrom, reviewTicketDescription, type ReviewSteps } from '@/lib/guest-review-steps';
import { ownerRezBookingUrl } from '@/lib/ownerrez-links';

export const Route = createFileRoute('/_authenticated/routines/guest-review/$reviewId')({
  head: () => ({ meta: [
    { title: 'Guest review · Resolve Operations' },
    { name: 'description', content: 'Respond to a guest review and handle any maintenance item.' },
    { property: 'og:title', content: 'Guest review · Resolve Operations' },
    { property: 'og:description', content: 'Respond to a guest review and handle any maintenance item.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  component: GuestReviewPage,
});

const PROP = 'name,nickname,address_line1,unit,city,state,postal_code,ownerrez_property_id';
const shortDate = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone:'America/Chicago', month:'short', day:'numeric' }).format(new Date(iso));

function GuestReviewPage() {
  const { reviewId } = Route.useParams();
  const { demoMode, demoReady } = useDemo();
  const role = useRole();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const saveAction = useServerFn(saveGuestReviewAction);
  const key = reviewCheckKey(reviewId);
  const q = useQuery({ queryKey: ['guest-review', reviewId], enabled: demoReady, queryFn: async () => {
    const [r, c] = await Promise.all([
      supabase.from('guest_feedback').select(`id, property_id, ownerrez_booking_id, rating, summary, submitted_at, booking_platform, source_url, properties(${PROP})`).eq('id', reviewId).maybeSingle(),
      supabase.from('routine_controls').select('id, status, answers, follow_up_ticket_id').eq('kind', 'guest_review').eq('event_key', key).maybeSingle(),
    ]);
    if (r.error || c.error) throw new Error('This review could not load.');
    let ticket: { id: string; title: string | null; description: string | null } | null = null;
    if (c.data?.follow_up_ticket_id) {
      const t = await supabase.from('tickets').select('id, title, description').eq('id', c.data.follow_up_ticket_id).maybeSingle();
      if (t.error) throw new Error('The linked ticket could not load.');
      ticket = t.data ?? null;
    }
    return { review: r.data, check: c.data, ticket };
  } });
  const review = q.data?.review;
  const address = review ? formatPropertyLabel(review.properties).primary : '';
  useShellPageLabel(address || 'Guest review');
  if (!demoReady || q.isLoading) return <p role="status" className="py-6 text-muted-foreground">Loading review...</p>;
  if (q.error || !review) return <div role="alert" className="space-y-3 py-6"><p>This review could not be found.</p><Button asChild variant="outline"><Link to="/routines/guest-reviews">Back to Guest reviews</Link></Button></div>;
  const check = q.data?.check ?? null;
  const steps: ReviewSteps = reviewStepsFrom(check?.answers, check?.follow_up_ticket_id);
  const closed = check?.status === 'completed' || check?.status === 'cancelled';
  const channel = review.booking_platform ?? 'the booking channel';
  const bookingUrl = ownerRezBookingUrl(review.ownerrez_booking_id);
  const locked = closed || role.readOnly || busy;

  async function save(patch: Partial<{ responded: boolean; no_maintenance: boolean }>, close = false) {
    if (!role.userId || !review) return;
    setBusy(true);
    try {
      const field = patch.responded !== undefined ? 'responded' : patch.no_maintenance !== undefined ? 'no_maintenance' : null;
      await saveAction({ data: { reviewId, operation: close ? 'guest_review_close' : 'guest_review_step',
        ...(field ? { field, value: patch[field] } : {}) } });
      if (close) toast.success(`Review closed · ${address}`);
      await Promise.all([qc.invalidateQueries({ queryKey: ['guest-review', reviewId] }), qc.invalidateQueries({ queryKey: ['operations-guest-reviews'] })]);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Not saved. Try again.'); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-3xl space-y-5">
    <header>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">Guest review · Team A</p>
      <h1 className="break-words text-2xl font-bold">{address}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{review.rating === null ? 'Not rated' : `${review.rating} stars`} · {review.booking_platform ?? 'Booking channel'} · {shortDate(review.submitted_at)}</p>
    </header>
    <section className="space-y-3 rounded-xl border border-border bg-card p-5"><h2 className="font-semibold">Public review</h2><p className="whitespace-pre-wrap break-words text-sm">“{review.summary ?? 'Review text is not available.'}”</p></section>
    <section className="space-y-2 rounded-xl border border-border bg-card p-5" aria-label="Private feedback">
      <h2 className="font-semibold">Private feedback</h2>
      {bookingUrl ? <a href={bookingUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">Read private feedback in OwnerRez <ExternalLink className="size-3.5" aria-hidden="true" /></a> : <p className="text-sm text-muted-foreground">Check private feedback in OwnerRez.</p>}
    </section>
    <section className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Review steps">
      <div className="space-y-2 p-5">
        <label className="flex min-h-11 items-center gap-3 font-semibold"><Checkbox checked={steps.responded} disabled={locked} onCheckedChange={v => void save({ responded: v === true })} />1. Responded to the review</label>
        <p className="text-sm text-muted-foreground">Reply to the review in OwnerRez, then check this.</p>
        {bookingUrl && <a href={bookingUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">Open booking in OwnerRez <ExternalLink className="size-3.5" aria-hidden="true" /></a>}
        {review.source_url && <a href={review.source_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">Open review in {channel} <ExternalLink className="size-3.5" aria-hidden="true" /></a>}
      </div>
      <div className="space-y-3 p-5">
        <h2 className="font-semibold">2. Maintenance items</h2>
        <p className="text-sm text-muted-foreground">Anything broken or not working? Create a ticket so it gets fixed and tracked.</p>
        {steps.ticketId ? <div className="flex flex-wrap items-center gap-3">
          <Badge className="border-transparent bg-success/15 text-success">Ticket created</Badge>
          <span className="min-w-0 break-words text-sm">{q.data?.ticket?.title ?? q.data?.ticket?.description ?? 'Ticket'}</span>
          <Link to="/team-queue" search={{ team: 'b', ticket: steps.ticketId }} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">Open ticket</Link>
        </div> : <div className="flex flex-wrap items-center gap-4">
          <Button className="min-h-11" disabled={locked || steps.noMaintenance} onClick={() => void navigate({ to: '/new-ticket', search: { review: review.id, ...(review.property_id ? { property: review.property_id } : {}), description: reviewTicketDescription(review.summary ?? '') } })}>Create ticket from this review</Button>
          <label className="flex min-h-11 items-center gap-3 text-sm"><Checkbox checked={steps.noMaintenance} disabled={locked} onCheckedChange={v => void save({ no_maintenance: v === true })} />No maintenance item</label>
        </div>}
      </div>
    </section>
    <div className="space-y-2">
      {closed ? <Badge className="border-transparent bg-success/15 text-success">Closed</Badge>
        : <Button className="min-h-11" disabled={locked || !canCloseReview(steps)} onClick={() => void save({}, true)}>Close review</Button>}
      <p className="text-sm text-muted-foreground">Closes once you've responded and handled any maintenance item.</p>
    </div>
  </div>;
}
