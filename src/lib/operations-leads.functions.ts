import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
export const recordOperationsLeadContact=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({id:z.string().uuid(),action:z.enum(['options','follow_up'])}).parse(input))
 .handler(async({data,context})=>{
  const r=await context.supabase.rpc('record_operations_lead_contact' as never,{_id:data.id,_action:data.action} as never);
  if(r.error)throw new Error('The lead could not be saved. Refresh or ask the Operations Supervisor.');
  return r.data;
 });
