import { describe,expect,it } from 'bun:test';
import { operationsReviewRows,filterReviewRating,type OperationsReview } from '../operations-guest-reviews';
const now=Date.parse('2026-12-04T12:00:00Z');
const review:OperationsReview={id:'review-one',property_id:null,rating:4,summary:'The light is broken.',submitted_at:'2026-12-03T12:00:00Z',published_date_known:true,feedback_type:'external_review',booking_platform:'Airbnb',source_url:null,response_text:null,properties:null};
describe('Operations Guest reviews displayed population',()=>{
  const ratings=[5,4,3,2,1,null].map((rating,index)=>({...review,id:String(index),rating}));
  it('filters below five without including unrated reviews or changing order',()=>{
    expect(filterReviewRating(ratings,'below5').map(r=>r.rating)).toEqual([4,3,2,1]);
  });
  it('filters each exact rating',()=>{
    for(const rating of ['1','2','3','4','5']) expect(filterReviewRating(ratings,rating).map(r=>r.rating)).toEqual([Number(rating)]);
  });
  it('shows unrated separately and all ratings by default',()=>{
    expect(filterReviewRating(ratings,'unrated').map(r=>r.rating)).toEqual([null]);
    expect(filterReviewRating(ratings,'all')).toEqual(ratings);
    expect(filterReviewRating(ratings,'unknown')).toEqual(ratings);
  });
  it('keeps a closed review for fewer than seven days',()=>{
    expect(operationsReviewRows([review],[{event_key:'review:review-one',status:'completed',completed_at:'2026-11-28T12:00:00Z',updated_at:'2026-11-28T12:00:00Z'}],now)[0]?.closed).toBe(true);
  });
  it('drops a closed review seven days after closure',()=>{
    expect(operationsReviewRows([review],[{event_key:'review:review-one',status:'completed',completed_at:'2026-11-27T12:00:00Z',updated_at:'2026-11-27T12:00:00Z'}],now)).toEqual([]);
  });
  it('shows newest first rather than prioritizing low-star reviews',()=>{
    expect(operationsReviewRows([review,{...review,id:'review-two',rating:5,submitted_at:'2026-12-04T11:00:00Z'}],[],now).map(r=>r.id)).toEqual(['review-two','review-one']);
  });
  it('keeps historical reviews without a known publish date out of active work',()=>{
    expect(operationsReviewRows([{...review,published_date_known:false}],[],now)).toEqual([]);
  });
});