DO $pre$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='onboarding_template_tasks' AND column_name='holds_step_ids') THEN
    RAISE EXCEPTION 'The holds column already exists.';
  END IF;
  IF to_regprocedure('public.onboarding_owner_holds(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'An owner hold function already exists.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='onboarding_tasks' AND column_name='exception_reason') THEN
    RAISE EXCEPTION 'The existing Authorised exception fields are missing.';
  END IF;
END $pre$;
ALTER TABLE public.onboarding_template_tasks ADD COLUMN holds_step_ids uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.onboarding_template_tasks.holds_step_ids IS 'Optional: steps in the same plan that wait until this owner touchpoint is done. Empty = owner work never blocks.';

CREATE OR REPLACE FUNCTION private.check_step_owner_holds()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN
  NEW.holds_step_ids := coalesce((SELECT array_agg(DISTINCT x) FROM unnest(NEW.holds_step_ids) x), '{}'::uuid[]);
  IF cardinality(NEW.holds_step_ids) = 0 THEN RETURN NEW; END IF;
  IF cardinality(NEW.holds_step_ids) > 20 THEN RAISE EXCEPTION 'Hold 20 steps or fewer.'; END IF;
  IF NEW.id = ANY(NEW.holds_step_ids) THEN RAISE EXCEPTION 'A step cannot hold itself.'; END IF;
  IF NEW.owner_dependency IS NULL AND NOT coalesce(NEW.requires_owner_approval,false) AND NEW.opportunity IS NULL THEN
    RAISE EXCEPTION 'Only an owner touchpoint can hold other steps.';
  END IF;
  IF (SELECT count(*) FROM public.onboarding_template_tasks s WHERE s.id = ANY(NEW.holds_step_ids) AND s.template_id = NEW.template_id)
     <> cardinality(NEW.holds_step_ids) THEN
    RAISE EXCEPTION 'Held steps must be in the same plan.';
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER check_step_owner_holds BEFORE INSERT OR UPDATE OF holds_step_ids, owner_dependency, requires_owner_approval, opportunity
  ON public.onboarding_template_tasks FOR EACH ROW EXECUTE FUNCTION private.check_step_owner_holds();

CREATE OR REPLACE FUNCTION private.owner_touchpoint_done(_task_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM public.onboarding_tasks t WHERE t.id=_task_id AND (t.status='complete' OR t.owner_approval_status='approved'))
      OR EXISTS (SELECT 1 FROM public.work_items w WHERE w.source_task_id=_task_id AND w.kind='opportunity' AND w.status='complete');
$f$;

CREATE OR REPLACE FUNCTION private.owner_holds_for(_task_id uuid)
 RETURNS TABLE(touchpoint_task_id uuid, touchpoint_title text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT p.id, p.title
  FROM public.onboarding_tasks t
  JOIN public.onboarding_template_tasks s ON t.template_task_id = ANY(s.holds_step_ids)
  JOIN public.onboarding_tasks p ON p.template_task_id = s.id AND p.property_id = t.property_id AND p.archived_at IS NULL
  WHERE t.id = _task_id AND t.template_task_id IS NOT NULL AND NOT private.owner_touchpoint_done(p.id)
  ORDER BY p.title;
$f$;
REVOKE ALL ON FUNCTION private.owner_holds_for(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.owner_touchpoint_done(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.owner_hold_completion_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _title text;
BEGIN
  IF NEW.status = 'complete' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'complete')
     AND nullif(btrim(coalesce(NEW.exception_reason,'')),'') IS NULL THEN
    SELECT touchpoint_title INTO _title FROM private.owner_holds_for(NEW.id) LIMIT 1;
    IF _title IS NOT NULL THEN
      RAISE EXCEPTION 'Waiting on owner: %. Record an authorised exception with a reason to move forward.', _title;
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER owner_hold_completion_guard BEFORE UPDATE OF status ON public.onboarding_tasks
  FOR EACH ROW EXECUTE FUNCTION private.owner_hold_completion_guard();

CREATE OR REPLACE FUNCTION public.onboarding_owner_holds(_property_id uuid)
 RETURNS TABLE(task_id uuid, touchpoint_task_id uuid, touchpoint_title text, exception_reason text)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT (private.is_staff(auth.uid()) OR public.is_onboarding_staff(auth.uid())) OR NOT private.onboarding_scope_ok(auth.uid(), _property_id) THEN
    RAISE EXCEPTION 'This home is outside your onboarding scope.';
  END IF;
  RETURN QUERY SELECT t.id, h.touchpoint_task_id, h.touchpoint_title, t.exception_reason
    FROM public.onboarding_tasks t CROSS JOIN LATERAL private.owner_holds_for(t.id) h
    WHERE t.property_id=_property_id AND t.status='open' AND t.archived_at IS NULL;
END $f$;

REVOKE ALL ON FUNCTION public.onboarding_owner_holds(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.onboarding_owner_holds(uuid) TO authenticated;