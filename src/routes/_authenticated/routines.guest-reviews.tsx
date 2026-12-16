import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useDemo } from '@/components/DemoProvider';
import { useShellPageLabel } from '@/components/nav/ShellNav';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Link } from '@tanstack/react-router';
import { operationsGuestReviewsOptions, filterReviewRating } from '@/lib/operations-guest-reviews';
import { formatPropertyLabel } from '@/lib/property-label';
import { reviewProgressLabel } from '@/lib/guest-review-steps';

export const Route=createFileRoute('/_authenticated/routines/guest-reviews')({
  validateSearch: (search: Record<string, unknown>): { rating?: string } => ({ ...(typeof search['rating'] === 'string' || typeof search['rating'] === 'number' ? { rating: String(search['rating']) } : {}) }),
  head:()=>({meta:[
    {title:'Guest reviews · Resolve Operations'},
    {name:'description',content:'Team A guest reviews, responses and linked maintenance follow-up.'},
    {property:'og:title',content:'Guest reviews · Resolve Operations'},
    {property:'og:description',content:'Review guest feedback by home and track the work that follows.'},
    {property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},
  ]}),
  component:GuestReviewsPage,
});
function GuestReviewsPage(){
  const {demoMode,demoReady}=useDemo();
  useShellPageLabel('Guest reviews');
  if(!demoReady) return <p role="status" className="py-6 text-muted-foreground">Loading guest reviews...</p>;
  return <GuestReviewsList demoMode={demoMode}/>;
}
function GuestReviewsList({demoMode}:{demoMode:boolean}){
  const {data:allRows}=useSuspenseQuery(operationsGuestReviewsOptions(demoMode));
  const {rating}=Route.useSearch();
  const navigate=Route.useNavigate();
  const selected=['below5','unrated','1','2','3','4','5'].includes(rating??'') ? rating! : 'all';
  const rows=filterReviewRating(allRows,selected);
  return <div className="space-y-5">
    <header><p className="mb-1 text-xs font-semibold text-muted-foreground">Team A · Routine Work</p><h1 className="text-2xl font-bold">Guest reviews</h1><p className="mt-2 text-sm text-muted-foreground">Respond to every review. If it mentions something broken, create a ticket from it.</p></header>
    <label className="flex flex-wrap items-center gap-3 text-sm font-medium">Rating
      <select aria-label="Review rating" className="min-h-11 rounded-md border border-input bg-background px-3" value={selected} onChange={e=>void navigate({search:prev=>{ const {rating:oldRating,...rest}=prev; return {...rest,...(e.target.value==='all'?{}:{rating:e.target.value})}; }})}>
        <option value="all">All ratings</option><option value="below5">Below 5 stars</option><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option><option value="unrated">Not rated</option>
      </select>
    </label>
    {!rows.length?<p className="py-6 text-sm text-muted-foreground">No guest reviews here right now.</p>:<div className="divide-y divide-border border-y border-border">
      {rows.map(r=><article key={r.id} className="flex flex-wrap items-start justify-between gap-4 py-5">
        <div className="min-w-0 flex-1 basis-64 space-y-2">
          <div className="flex flex-wrap items-center gap-2"><h2 className="break-words text-base font-semibold">{formatPropertyLabel(r.properties).primary}</h2><Badge variant="outline" className={r.rating!==null&&r.rating<5?'border-destructive/30 bg-destructive/10 text-destructive':''}>{r.rating===null?'Not rated':`${r.rating} stars`}</Badge></div>
          <p className="text-xs text-muted-foreground">{r.booking_platform??'Booking channel'} · {new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric'}).format(new Date(r.submitted_at))}</p>
          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{r.summary??'Review text is not available.'}</p>
        </div>
        <div className="flex min-h-11 shrink-0 items-center gap-3"><Badge variant="outline" className={r.closed?'border-success/30 text-success':'text-muted-foreground'}>{reviewProgressLabel(r.steps,r.closed)}</Badge>
          <Button asChild variant="outline" className="min-h-11"><Link to="/routines/guest-review/$reviewId" params={{reviewId:r.id}}>Open</Link></Button>
        </div>
      </article>)}
    </div>}
  </div>;
}