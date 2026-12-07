import { describe,it,expect } from 'bun:test';
import { immediateHandoffItem } from '@/lib/operations-handoff';
import { leadNextFollowUp } from '@/lib/operations-leads';
import { operationsClaimRows } from '@/lib/operations-claims';
import { reviewItem } from '@/lib/team-b-view';
import type { ClaimRow } from '@/lib/claim-types';
describe('Operations finish rules',()=>{
 it('accepts a handoff without a note',()=>expect(immediateHandoffItem('ticket','next')).toEqual({ticket_id:'ticket',to_user:'next',to_role:null,immediate:true,note:''}));
 it('sets every email lead follow-up exactly two days later',()=>expect(leadNextFollowUp('2026-12-07T23:15:00.000Z')).toBe('2026-12-09T23:15:00.000Z'));
 it('keeps recovered claims visible until closed',()=>{const rows=[{id:'one',is_demo:false,stage:'recovered',deadline_on:'2026-12-09',created_at:'2026-12-07'},{id:'two',is_demo:false,stage:'closed',created_at:'2026-12-06'}] as ClaimRow[];expect(operationsClaimRows(rows,'all',()=>null,false).map(r=>r.id)).toEqual(['one']);});
 it('puts a canonical inspection review beside cleaning and lawn',()=>expect(reviewItem({source:'routine',id:'inspection',status:'due',department:'inspection',due_at:'2026-12-07T18:00:00Z',title:'Inspection',property:'Home'})?.tab).toBe('inspection'));
 it('keeps lawn reviews in their own tab',()=>expect(reviewItem({source:'routine',id:'lawn',status:'due',due_at:'2026-12-07T18:00:00Z',title:'Mowing',property:'Home'})?.tab).toBe('lawn'));
});
