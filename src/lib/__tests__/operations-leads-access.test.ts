import {describe,it,expect} from 'bun:test';
import {operationsMenu} from '../shell-nav';
import {can,type AppRole} from '../permissions';
import {canOpenPath} from '../route-access';
const menu=(roles:AppRole[])=>operationsMenu({can:c=>can(roles,c),canOpen:p=>canOpenPath(p,{roles}),flagEnabled:()=>false});
describe('Operations email lead entry points',()=>{
 it('a Property Coordinator can enter both Team A email lead lists',()=>{
  expect(menu(['tech']).find(g=>g.label==='Team A')?.items.filter(i=>i.to.startsWith('/leads')).map(i=>i.to)).toEqual(['/leads','/leads/options-sent']);
  expect(canOpenPath('/leads',{roles:['tech']})).toBe(true);
  expect(canOpenPath('/leads/options-sent',{roles:['tech']})).toBe(true);
 });
 it('opening email lead lists does not grant a coordinator Direct Booking settings access',()=>expect(canOpenPath('/direct-bookings/settings',{roles:['tech']})).toBe(false));
 it('homeowners and vendors receive no Operations email lead menu entries',()=>{
  for(const roles of [['owner'],['vendor']] as AppRole[][])expect(menu(roles).flatMap(g=>g.items).filter(i=>i.to.startsWith('/leads'))).toEqual([]);
 });
});
