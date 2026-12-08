import {describe,it,expect} from 'bun:test';
import {PAGE_GUIDES,DRAWER_GUIDES,pageGuideFor} from '../page-guides';
const requiredGuide=(key:string,drawer=false)=>{const guide=(drawer?DRAWER_GUIDES:PAGE_GUIDES)[key];if(!guide)throw new Error(`Missing guide: ${key}`);return guide;};
describe('current page and drawer guide resolution',()=>{
 it('resolves the actual homeowner history URL, including its trailing slash',()=>{
  expect(pageGuideFor('/owner/history')).toBe(requiredGuide('/owner/history'));
  expect(pageGuideFor('/owner/history/')).toBe(requiredGuide('/owner/history'));
 });
 it('resolves the actual import URL rather than the file-route identifier',()=>expect(pageGuideFor('/integrations/notion-import')).toBe(requiredGuide('/integrations/notion-import')));
 it('prefers the exact new-ticket guide over a dynamic ticket guide',()=>expect(pageGuideFor('/tickets/new')).toBe(requiredGuide('/tickets/new')));
 it('resolves a concrete ticket to its canonical detail guide',()=>expect(pageGuideFor('/tickets/ticket-123')).toBe(requiredGuide('/tickets/$ticketId')));
 it('uses claim detail help only while that drawer context is present',()=>{
  expect(pageGuideFor('/claims','claim')).toBe(requiredGuide('claim',true));
  expect(pageGuideFor('/claims',null)).toBe(requiredGuide('/claims'));
 });
 it('an unknown drawer context does not hide the current page guide',()=>expect(pageGuideFor('/team','unknown')).toBe(requiredGuide('/team')));
});
