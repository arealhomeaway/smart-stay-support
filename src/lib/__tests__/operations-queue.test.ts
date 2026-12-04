import { describe, expect, it } from 'bun:test';
import { liveOperationsTicket, operationsTicketTeam, operationsQueueView, type OperationsQueueRow } from '../operations-queue';
const ticket = { id:'t', status:'open', priority:'p2', created_at:'2026-11-20T12:00:00Z', functional_role_code:'po_day' };
const row: OperationsQueueRow = { id:'ticket:a', recordId:'a', source:'ticket', title:'Leak', property:'1 Main St', property_id:'home', priority:'p2', status:'open', tab:'reported', owner:null, due_on:'2026-12-04', due_at:null, due_locked:false, reported_at:null, sourceLabel:'Breezeway reported issue' };
describe('approved Operations queue population', () => {
  it('excludes onboarding homes, including carryovers, from Operations queues', () => {
    expect(liveOperationsTicket({ ...ticket, properties:{ lifecycle_status:'onboarding' }, from_handoff:true })).toBe(false);
  });
  it('excludes held, old backlog, archived and demo work without modifying records', () => {
    for (const change of [{ import_hold:'backlog_review' }, { created_at:'2026-11-15T12:00:00Z' }, { archived_at:'2026-12-01' }, { is_demo:true }])
      expect(liveOperationsTicket({ ...ticket, ...change })).toBe(false);
    expect(liveOperationsTicket(ticket)).toBe(true);
  });
  it('keeps a Team B ticket in Team B even when someone from Team A owns it', () => {
    expect(operationsTicketTeam({ ...ticket, assigned_to:'team-a-person' },'guest_experience')).toBe('property_operations');
  });
  it('keeps arrival checks in Team A', () => {
    expect(operationsTicketTeam({ ...ticket, external_source:'ownerrez', external_id:'arrival:123' })).toBe('guest_experience');
  });
  it('uses the exact displayed rollup rows for the tab count', () => {
    const result=operationsQueueView([row,{ ...row,id:'ticket:b',recordId:'b',priority:'p1' }, { ...row,id:'ticket:c',recordId:'c',property_id:'other' }],'reported','today',new Date('2026-12-04T18:00:00Z'));
    expect(result.rows).toHaveLength(2); expect(result.counts.reported).toBe(2);
    expect(result.rows.find(r=>r.rollup)?.rollup).toHaveLength(2);
  });
  it('today includes late work, next week does not include this week, closed shows closed only', () => {
    const rows=[{ ...row,id:'late',due_on:'2026-12-03' },{ ...row,id:'next',due_on:'2026-12-07' },{ ...row,id:'closed',status:'closed' }];
    const now=new Date('2026-12-04T18:00:00Z');
    expect(operationsQueueView(rows,'reported','today',now).rows.map(r=>r.id)).toEqual(['late']);
    expect(operationsQueueView(rows,'reported','next',now).rows.map(r=>r.id)).toEqual(['next']);
    expect(operationsQueueView(rows,'reported','closed',now).rows.map(r=>r.id)).toEqual(['closed']);
  });
});
