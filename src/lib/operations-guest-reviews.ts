import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { reviewCheckKey, reviewNeedsCheck } from './record-routine';
import type { PropertyLabelFields } from './property-label';
import { reviewStepsFrom, type ReviewSteps } from './guest-review-steps';

export type OperationsReview = {
  id:string; property_id:string|null; rating:number|null; summary:string|null;
  submitted_at:string; published_date_known:boolean; feedback_type:string;
  booking_platform:string|null; source_url:string|null; response_text:string|null;
  properties:PropertyLabelFields|null;
};
export type OperationsReviewCheck = {
  event_key:string; status:string; completed_at:string|null; updated_at:string;
  id?:string; answers?:unknown; follow_up_ticket_id?:string|null;
};
export function filterReviewRating<T extends { rating: number | null }>(rows: T[], rating: string) {
  return rows.filter(row => {
    if (rating === 'below5') return row.rating !== null && row.rating < 5;
    if (rating === 'unrated') return row.rating === null;
    if (['1', '2', '3', '4', '5'].includes(rating)) return row.rating === Number(rating);
    return true;
  });
}
export function operationsReviewRows(reviews:OperationsReview[], checks:OperationsReviewCheck[], now = Date.now()) {
  const byKey = new Map<string,OperationsReviewCheck>();
  for(const check of checks) {
    const old=byKey.get(check.event_key);
    if(!old || old.updated_at<check.updated_at) byKey.set(check.event_key,check);
  }
  const closedKeys=new Set(checks.filter(c=>c.status==='completed'||c.status==='cancelled').map(c=>c.event_key));
  return reviews.flatMap(review=>{
    const check=byKey.get(reviewCheckKey(review.id));
    const closed=Boolean(check && (check.status==='completed'||check.status==='cancelled'));
    if(closed && check) {
      const closedAt=Date.parse(check.completed_at??check.updated_at);
      if(!Number.isFinite(closedAt)||now-closedAt>=7*86_400_000) return [];
    } else if(!reviewNeedsCheck(review,closedKeys,now)) return [];
    const steps:ReviewSteps=reviewStepsFrom(check?.answers,check?.follow_up_ticket_id);
    return [{...review,closed,steps,routineId:check?.id??null}];
  }).sort((a,b)=>b.submitted_at.localeCompare(a.submitted_at));
}

export function operationsGuestReviewsOptions(demoMode:boolean) {
  return queryOptions({
    queryKey:['operations-guest-reviews',demoMode], refetchInterval:60_000,
    queryFn:async ()=>{
      const reviews:OperationsReview[]=[];
      const checks:OperationsReviewCheck[]=[];
      for(let from=0;;from+=500) {
        const {data,error}=await supabase.from('guest_feedback')
          .select('id, property_id, rating, summary, submitted_at, published_date_known, feedback_type, booking_platform, source_url, response_text, properties(name,nickname,address_line1,unit,city,state,postal_code,ownerrez_property_id)')
          .eq('is_demo',demoMode).eq('feedback_type','external_review').order('id').range(from,from+499);
        if(error) throw new Error('Guest reviews could not load.');
        reviews.push(...(data??[])); if(!data || data.length<500) break;
      }
      for(let from=0;;from+=500) {
        const {data,error}=await supabase.from('routine_controls')
          .select('id,event_key,status,completed_at,updated_at,answers,follow_up_ticket_id').eq('is_demo',demoMode).eq('kind','guest_review')
          .order('id').range(from,from+499);
        if(error) throw new Error('Guest reviews could not load.');
        checks.push(...(data??[])); if(!data || data.length<500) break;
      }
      return operationsReviewRows(reviews,checks);
    },
  });
}