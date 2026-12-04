/** One arrival list: four saved answers, sorted by check-in with flagged checks first. */
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { arrivalProgress, arrivalDateTime, arrivalBookedLine, isSameDayBooking } from '@/lib/arrival-check';
import { formatPropertyLabel } from '@/lib/property-label';
import { arrivalListOptions } from '@/lib/arrival-workspace';

export function useRoutineArrivals(demoMode: boolean, demoReady = true) {
  return useQuery({
    ...arrivalListOptions(demoMode), enabled: demoReady,
  });
}

export function ArrivalChecksSection({demoMode, demoReady = true}: {demoMode: boolean; demoReady?: boolean}) {
  const q = useRoutineArrivals(demoMode, demoReady);
  return <section className="rounded-lg border border-border bg-card" aria-labelledby="arrival-list-title">
    <div className="space-y-1 border-b border-border p-4 sm:p-5">
      <h2 id="arrival-list-title" className="text-base font-semibold">Arrival checks</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">One per check-in, next-day and same-day bookings alike. New bookings appear within 15 minutes of the OwnerRez sync. Due before check-in.</p>
    </div>
    {q.isPending ? <p className="p-5 text-sm text-muted-foreground">Loading arrival checks...</p> : q.error ? <div role="alert" className="p-5 text-sm text-destructive">Arrival checks could not load. <Button variant="link" onClick={() => void q.refetch()}>Try again</Button></div> : !q.data?.length ? <p className="p-5 text-sm text-muted-foreground">No arrival checks open.</p> : <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-left text-sm" data-testid="arrival-checks">
        <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Property</th><th className="px-4 py-3 font-medium">Check-in</th><th className="px-4 py-3 font-medium">Booking</th><th className="px-4 py-3 font-medium">Progress</th><th className="px-5 py-3"><span className="sr-only">Open</span></th></tr></thead>
        <tbody>{q.data.map(r => <tr key={r.id} className="border-t border-border">
          <td className="px-5 py-3 font-semibold">{r.properties?.address_line1 ? formatPropertyLabel(r.properties).primary : r.home_label}</td>
          <td className="whitespace-nowrap px-4 py-3">{arrivalDateTime(r.check_in_at)}</td>
          <td className="px-4 py-3"><div className="flex flex-wrap items-center gap-2">{isSameDayBooking(r.booked_at,r.arrival_on) && <Badge variant="outline" className="border-warning/30 text-warning">Same-day</Badge>}<span className="whitespace-nowrap text-xs text-muted-foreground">{arrivalBookedLine(r.booked_at)}</span></div></td>
          <td className="px-4 py-3"><Badge variant="outline" className={r.status === 'complete' ? 'border-success/30 text-success' : r.recheck_flag ? 'border-warning/30 text-warning' : 'text-muted-foreground'}>{r.status === 'complete' ? 'Closed' : `${r.recheck_flag ? 'Recheck · ' : ''}${arrivalProgress(r.steps as Record<string, unknown>).label}`}</Badge></td>
          <td className="px-5 py-3 text-right">{r.ticket_id && <Button asChild variant="outline" size="sm" className="min-h-11"><Link to="/routines/$ticketId" params={{ticketId: r.ticket_id}}>Open</Link></Button>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
