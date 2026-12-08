import { describe, expect, it } from 'bun:test';
import { operationsTimeOffDates } from '@/lib/operations-coverage';
import { centralInstant } from '@/lib/team-schedule';
describe('compact coverage date entry',()=>{
 const now=new Date('2026-12-08T01:00:00Z');
 it('accepts the mockup single-day entry',()=>expect(operationsTimeOffDates('Mon Dec 1',now)).toEqual({from:'2026-12-01',to:'2026-12-01'}));
 it('keeps a multi-day range inclusive',()=>{
  const dates=operationsTimeOffDates('Dec 10 to Dec 12',now);
  expect(dates).toEqual({from:'2026-12-10',to:'2026-12-12'});
  expect(centralInstant(dates?.to ?? '',1440)).toBe('2026-12-13T06:00:00.000Z');
 });
 it('refuses impossible or backwards dates',()=>{
  expect(operationsTimeOffDates('Feb 30',now)).toBeNull();
  expect(operationsTimeOffDates('Dec 12 to Dec 10',now)).toBeNull();
  expect(operationsTimeOffDates('',now)).toBeNull();
 });
});