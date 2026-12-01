-- Undo #45. Voided steps stay voided (history kept); restore them one by one if needed.
DROP TRIGGER IF EXISTS exhibit_d_choice_required ON public.onboarding_tasks;
DROP FUNCTION IF EXISTS private.exhibit_d_choice_required();
DROP FUNCTION IF EXISTS public.set_exhibit_d_option(uuid, text);
DROP FUNCTION IF EXISTS private.onboarding_task_utility_role(jsonb, uuid);
ALTER TABLE public.onboarding_projects DROP CONSTRAINT IF EXISTS onboarding_projects_exhibit_d_option_check;
ALTER TABLE public.onboarding_projects DROP COLUMN IF EXISTS exhibit_d_set_by, DROP COLUMN IF EXISTS exhibit_d_set_at, DROP COLUMN IF EXISTS exhibit_d_option;
