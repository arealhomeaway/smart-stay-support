-- automations-list undo: removes only the new functions. Switch values and audit lines stay.
DROP FUNCTION IF EXISTS public.set_automation_switch(text, boolean, text);
DROP FUNCTION IF EXISTS public.automation_job_health();
DROP FUNCTION IF EXISTS private.automation_switch_protected(text);
DROP FUNCTION IF EXISTS private.can_view_automations(uuid);
DROP FUNCTION IF EXISTS private.can_edit_automations(uuid);
