import {describe,it,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {operationsMenu} from '../shell-nav';
import {can,type AppRole} from '../permissions';
import {canOpenPath} from '../route-access';
const menu=(roles:AppRole[])=>operationsMenu({can:c=>can(roles,c),canOpen:p=>canOpenPath(p,{roles}),flagEnabled:()=>false});
// Ops Fix 3 (Emily, Dec 15): Direct Bookings is the one place for booking requests.
describe('Operations email lead entry points',()=>{
 it('no Leads entries in any menu; a Property Coordinator reaches email leads through Direct Bookings',()=>{
  for(const roles of [['tech'],['manager'],['admin'],['owner'],['vendor']] as AppRole[][])expect(menu(roles).flatMap(g=>g.items).filter(i=>i.to.startsWith('/leads'))).toEqual([]);
  expect(menu(['tech']).flatMap(g=>g.items).map(i=>i.to)).toContain('/direct-bookings');
  expect(canOpenPath('/direct-bookings',{roles:['tech']})).toBe(true);
 });
 it('the two old Leads addresses land on Direct Bookings',()=>{
  for(const f of ['leads.index.tsx','leads.options-sent.tsx'])expect(readFileSync(`src/routes/_authenticated/${f}`,'utf8')).toContain("throw redirect({ to: '/direct-bookings', replace: true })");
 });
 it('Direct Bookings shows unanswered email leads under Open and options-sent ones under Waiting on the partner',()=>{
  const page=readFileSync('src/routes/_authenticated/direct-bookings.index.tsx','utf8');
  expect(page).toContain('{view === "open" ? <EmailLeadRows /> : view === "partner" ? <EmailLeadRows sent /> : null}');
 });
 it('opening email leads does not grant a coordinator Direct Booking settings access',()=>expect(canOpenPath('/direct-bookings/settings',{roles:['tech']})).toBe(false));
});
