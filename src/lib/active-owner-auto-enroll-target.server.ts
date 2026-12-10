import type { SupabaseClient } from '@supabase/supabase-js';

/** Verify the target through the caller's RLS before opening privileged setup. */
export async function assertAutoEnrollmentTarget(actor: SupabaseClient, propertyId: string, userId: string) {
 const [home, project] = await Promise.all([
  actor.from('properties').select('id,created_by,lifecycle_status,archived_at').eq('id',propertyId).maybeSingle(),
  actor.from('onboarding_projects').select('owner_type,modules').eq('property_id',propertyId).neq('status','cancelled').order('created_at',{ascending:false}).limit(1).maybeSingle(),
 ]);
 if (home.error || project.error) throw Error("This home's access could not be checked.");
 if (!home.data || home.data.archived_at) throw Error('This home is not available for Active Owner setup.');
 const selected = project.data?.owner_type === 'Active Owner' || project.data?.modules?.includes('active_owner') === true;
 const addedByCaller = home.data.created_by === userId && home.data.lifecycle_status === 'onboarding';
 if (!selected && !addedByCaller) throw Error('This home has not been selected for Active Owner setup.');
}