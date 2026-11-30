import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { EmailDepartment } from './email-template-library';

export const getEmailTemplateLibrary = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { department: EmailDepartment }) => {
    if (!['onboarding', 'operations'].includes(data?.department)) throw new Error('Choose a department.');
    return data;
  })
  .handler(async ({ data, context }) => {
    const { loadEmailLibrary } = await import('./email-template-library.server');
    return loadEmailLibrary(context.supabase, context.userId, data.department);
  });