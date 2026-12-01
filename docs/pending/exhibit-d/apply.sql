-- #45 Exhibit D choice. Additive: one column set, one caller-authenticated RPC, one completion guard.
ALTER TABLE public.onboarding_projects
  ADD COLUMN IF NOT EXISTS exhibit_d_option text,
  ADD COLUMN IF NOT EXISTS exhibit_d_set_at timestamptz,
  ADD COLUMN IF NOT EXISTS exhibit_d_set_by uuid;
ALTER TABLE public.onboarding_projects
  ADD CONSTRAINT onboarding_projects_exhibit_d_option_check CHECK (exhibit_d_option IS NULL OR exhibit_d_option IN ('1','2','3'));

-- A Task's utility role: its own setting, else its plan step's.
CREATE OR REPLACE FUNCTION private.onboarding_task_utility_role(_kind_settings jsonb, _template_task_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(_kind_settings->>'utilityRole',
    (SELECT tt.kind_settings->>'utilityRole' FROM public.onboarding_template_tasks tt WHERE tt.id = _template_task_id));
$$;

CREATE OR REPLACE FUNCTION public.set_exhibit_d_option(_property_id uuid, _option text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  p public.onboarding_projects%ROWTYPE;
  reason text := 'Owner manages and pays all utilities (Option 3 on Exhibit D)';
  voided int := 0;
  t record;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  IF _option NOT IN ('1','2','3') THEN RAISE EXCEPTION 'Choose Option 1, 2 or 3.'; END IF;
  SELECT * INTO p FROM public.onboarding_projects WHERE property_id = _property_id AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This home has no onboarding project.'; END IF;
  IF NOT (public.is_onboarding_director(uid) OR public.has_role(uid, 'admin') OR p.project_manager = uid OR p.utility_manager = uid OR p.director = uid
          OR EXISTS (SELECT 1 FROM jsonb_each_text(coalesce(p.role_assignments, '{}'::jsonb)) r WHERE r.value = uid::text)) THEN
    RAISE EXCEPTION 'You do not have access to this action.';
  END IF;
  IF p.exhibit_d_option IS NOT DISTINCT FROM _option THEN RETURN jsonb_build_object('option', _option, 'voided', 0); END IF;

  UPDATE public.onboarding_projects SET exhibit_d_option = _option, exhibit_d_set_at = now(), exhibit_d_set_by = uid WHERE id = p.id;
  INSERT INTO public.onboarding_project_events (project_id, property_id, kind, summary, prior_value, new_value, actor, is_demo)
  VALUES (p.id, _property_id, 'exhibit_d_option', 'Exhibit D option ' || _option, p.exhibit_d_option, _option, uid, coalesce(p.is_demo, false));

  IF _option = '3' THEN
    FOR t IN
      UPDATE public.onboarding_tasks ot
         SET archived_at = now(), archived_by = uid,
             exception_reason = 'Voided — not needed: ' || reason, exception_by = uid, exception_at = now()
       WHERE ot.property_id = _property_id AND ot.archived_at IS NULL AND ot.status <> 'complete'
         AND private.onboarding_task_utility_role(ot.kind_settings, ot.template_task_id) = 'utility_setup'
      RETURNING ot.id
    LOOP
      voided := voided + 1;
      INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, reason)
      VALUES (uid, 'onboarding_task_archived', 'onboarding_task', t.id, reason);
    END LOOP;
  END IF;
  RETURN jsonb_build_object('option', _option, 'voided', voided);
END $$;
REVOKE ALL ON FUNCTION public.set_exhibit_d_option(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_exhibit_d_option(uuid, text) TO authenticated;

-- The Exhibit D step cannot be completed on any path until the option is chosen.
CREATE OR REPLACE FUNCTION private.exhibit_d_choice_required()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'complete' AND OLD.status IS DISTINCT FROM 'complete'
     AND private.onboarding_task_utility_role(NEW.kind_settings, NEW.template_task_id) = 'exhibit_d_choice'
     AND NOT EXISTS (SELECT 1 FROM public.onboarding_projects p WHERE p.property_id = NEW.property_id AND p.exhibit_d_option IS NOT NULL) THEN
    RAISE EXCEPTION 'Choose the Exhibit D option first.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER exhibit_d_choice_required BEFORE UPDATE OF status ON public.onboarding_tasks
  FOR EACH ROW EXECUTE FUNCTION private.exhibit_d_choice_required();
