import type { SupabaseClient } from '@supabase/supabase-js';
import { templateAccess, templateDepartment, type EmailDepartment, type EmailTemplateRow } from './email-template-library';
import { kindSettings } from './onboarding-task-kinds';

export async function emailLibraryAccess(db: SupabaseClient, userId: string, department: EmailDepartment) {
  const [admin, director, onboarding, tech, supervisor] = await Promise.all([
    db.rpc('has_role', { _user_id: userId, _role: 'admin' }),
    db.rpc('is_onboarding_director', { _user_id: userId }),
    db.rpc('has_role', { _user_id: userId, _role: 'onboarding' }),
    db.rpc('has_role', { _user_id: userId, _role: 'tech' }),
    db.rpc('is_supervisor', { _user_id: userId }),
  ]);
  if ([admin, director, onboarding, tech, supervisor].some((r) => r.error)) throw new Error('Your template access could not be checked. Please try again.');
  return templateAccess(department, {
    admin: admin.data === true, director: director.data === true, onboarding: onboarding.data === true,
    operations: tech.data === true || supervisor.data === true, supervisor: supervisor.data === true,
  });
}

export async function assertEmailLibraryAccess(db: SupabaseClient, userId: string, department: EmailDepartment, edit = false) {
  const access = await emailLibraryAccess(db, userId, department);
  if (!(edit ? access.edit : access.read)) throw new Error(edit ? 'Only department leadership can edit these email templates.' : 'These email templates are for the other department.');
  return access;
}

export async function loadEmailLibrary(db: SupabaseClient, userId: string, department: EmailDepartment) {
  const access = await assertEmailLibraryAccess(db, userId, department);
  const result = await db.from('email_templates').select('id,name,audience,contexts,subject,body,active').order('name');
  if (result.error) throw new Error('Email templates could not be loaded. Please try again.');
  const templates = (result.data as EmailTemplateRow[]).filter((t) => templateDepartment(t.contexts) === department);
  if (department === 'onboarding') {
    const steps = await db.from('onboarding_template_tasks').select('title,stage,kind_settings');
    if (steps.error) throw new Error('Email template stages could not be loaded. Please try again.');
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    for (const t of templates) {
      t.stages = [...new Set((steps.data as { title: string; stage: string; kind_settings: unknown }[]).filter((s) =>
        kindSettings(s.kind_settings).emailTemplateId === t.id || normalize(s.title) === normalize(t.name),
      ).map((s) => s.stage))];
    }
  }
  return { templates, canEdit: access.edit };
}