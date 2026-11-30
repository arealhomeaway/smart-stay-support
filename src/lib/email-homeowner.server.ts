import type { SupabaseClient } from '@supabase/supabase-js';
import { canonicalEmailContacts } from './email-template-library';

/** Caller-scoped reads of the same owner record used by Homeowner details. */
export async function loadEmailHomeowners(db: SupabaseClient, ownerRecordId: string | null, propertyId: string) {
  const ownerResult = ownerRecordId
    ? await db.from('property_owners').select('name,email,co_owner_name,co_owner_email').eq('id', ownerRecordId).maybeSingle()
    : { data: null, error: null };
  if (ownerResult.error) throw new Error('Homeowner details could not be loaded. Please try again.');
  const owner = ownerResult.data as { name: string | null; email: string | null; co_owner_name: string | null; co_owner_email: string | null } | null;
  const links = await db.from('owner_program_properties')
    .select('program_id,owner_programs!inner(owner_user_id,archived_at)')
    .eq('property_id', propertyId).is('archived_at', null).is('owner_programs.archived_at', null);
  if (links.error) throw new Error('Homeowner details could not be loaded. Please try again.');
  const link = (links.data as unknown as { program_id: string; owner_programs: { owner_user_id: string | null } }[] | null)?.[0];
  const members = link
    ? await db.from('program_members').select('user_id').eq('program_id', link.program_id).eq('role', 'co_owner').is('removed_at', null)
    : { data: [], error: null };
  if (members.error) throw new Error('Co-owner details could not be loaded. Please try again.');
  const ids = [...new Set([link?.owner_programs.owner_user_id, ...(members.data ?? []).map((m: { user_id: string }) => m.user_id)].filter((id): id is string => Boolean(id)))];
  const profiles = ids.length
    ? await db.from('profiles').select('id,full_name,first_name,email').in('id', ids)
    : owner?.email
      ? await db.from('profiles').select('id,full_name,first_name,email').ilike('email', owner.email.trim())
      : { data: [], error: null };
  if (profiles.error) throw new Error('Homeowner names could not be loaded. Please try again.');
  const roster = (profiles.data ?? []).map((p: { id: string; full_name: string | null; first_name: string | null; email: string | null }) => ({
    ...p, role: link ? (p.id === link.owner_programs.owner_user_id ? 'primary' : 'co_owner') : 'primary',
  }));
  return canonicalEmailContacts(owner ?? { name: null, email: null }, roster);
}