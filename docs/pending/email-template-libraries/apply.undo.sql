BEGIN;
DROP POLICY IF EXISTS email_template_department_read ON public.email_templates;
DROP POLICY IF EXISTS email_template_department_insert ON public.email_templates;
DROP POLICY IF EXISTS email_template_department_update ON public.email_templates;
DROP POLICY IF EXISTS email_template_department_delete ON public.email_templates;
DROP FUNCTION IF EXISTS public.email_template_department_access(text[], boolean);
COMMIT;