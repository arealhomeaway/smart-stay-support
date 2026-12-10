import { describe, expect, it } from 'bun:test';
import { createLeadFromEmail } from '@/lib/outlook-lead.server';
import { emailLeadKind } from '@/lib/mail-categories';
import { operationsLeadRows } from '@/lib/operations-leads';
import type { LeadRow } from '@/lib/lead-types';
import type { OutlookSource } from '@/lib/outlook-email';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

const source:OutlookSource={mailbox:'test@example.com',messageId:'new-message',internetMessageId:null,conversationId:null,subject:'Insurance housing request',fromName:'Practice contact',fromAddress:'practice@example.com',toRecipients:[],receivedAt:'2026-12-08T00:00:00Z',webLink:null,hasAttachments:false,attachments:[],trigger:'lead'};
async function intake(categories:string[]){
 const rows:Record<string,unknown>[]=[];
 const fake={rpc:async(name:string,args:Record<string,unknown>)=>{
  if(name==='ingest_outlook_lead'){
   const input=args['_input'] as {row:Record<string,unknown>};rows.push(input.row);
   return {data:{leadId:'saved-lead',contactName:'Practice contact',source:'insurance',created:true},error:null};
  }
  expect(name).toBe('coordinator_for');expect(args['_team']).toBe('guest_experience');
  return {data:[{user_id:'scheduled-coordinator'}],error:null};
 },from:(table:string)=>({insert:(row:Record<string,unknown>)=>{
  if(table==='leads')rows.push(row);
  return {select:()=>({single:async()=>({data:{id:'saved-lead',contact_name:'Practice contact',source:'insurance'},error:null})})};
 }})} as unknown as SupabaseClient<Database>;
 await createLeadFromEmail(fake,{subject:source.subject,body:'Insurance housing for a guest',source,kind:emailLeadKind(categories),isTest:true});
 const saved=rows[0];
 if(!saved)throw new Error('Intake did not save a lead');
 return {...saved,id:'saved-lead',created_at:source.receivedAt,quote_sent_at:null} as unknown as LeadRow;
}
describe('mailbox to Operations Leads',()=>{
 it('shows an incoming tagged lead even when the source is insurance',async()=>{
  const row=await intake(['Resolve: lead']);
  expect(row.kind).toBeNull();
  expect(row.assigned_to).toBe('scheduled-coordinator');
  expect(row.source_detail).toMatchObject({origin:'outlook',system:'outlook'});
  expect(operationsLeadRows([row],false,true).map(l=>l.id)).toEqual(['saved-lead']);
 });
 it('keeps incoming Direct Bookings out of the separate Leads list',async()=>{
  const row=await intake(['Resolve: direct booking']);
  expect(row.kind).toBe('direct_booking');
  expect(operationsLeadRows([row],false,true)).toEqual([]);
 });
});