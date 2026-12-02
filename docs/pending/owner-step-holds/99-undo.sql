-- Removes the hold rule. Recorded exception reasons and audit lines stay.
DROP TRIGGER IF EXISTS owner_hold_completion_guard ON public.onboarding_tasks;
DROP TRIGGER IF EXISTS check_step_owner_holds ON public.onboarding_template_tasks;
DROP FUNCTION IF EXISTS public.onboarding_owner_holds(uuid);
DROP FUNCTION IF EXISTS private.owner_hold_completion_guard();
DROP FUNCTION IF EXISTS private.owner_holds_for(uuid);
DROP FUNCTION IF EXISTS private.owner_touchpoint_done(uuid);
DROP FUNCTION IF EXISTS private.check_step_owner_holds();
COMMENT ON COLUMN public.onboarding_template_tasks.holds_step_ids IS 'DEPRECATED: owner holds were undone; values kept for history.';
