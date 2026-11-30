BEGIN;
-- Add restrictive department boundaries without replacing existing authorization.
CREATE FUNCTION public.email_template_department_access(_contexts text[], _edit boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private, pg_temp
AS $function$
  SELECT auth.uid() IS NOT NULL AND public.is_staff(auth.uid()) AND
    CASE
      WHEN cardinality(_contexts) > 0 AND _contexts <@ ARRAY['onboarding_task']::text[] THEN
        public.has_role(auth.uid(), 'admin') OR public.is_onboarding_director(auth.uid())
        OR (NOT _edit AND public.has_role(auth.uid(), 'onboarding'))
      WHEN cardinality(_contexts) > 0 AND _contexts <@ ARRAY['ticket','work_order','property','direct_booking']::text[] THEN
        public.has_role(auth.uid(), 'admin') OR public.is_onboarding_director(auth.uid())
        OR public.is_supervisor(auth.uid()) OR (NOT _edit AND public.has_role(auth.uid(), 'tech'))
      ELSE false
    END
$function$;
REVOKE ALL ON FUNCTION public.email_template_department_access(text[],boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_template_department_access(text[],boolean) TO authenticated, service_role;
CREATE POLICY email_template_department_read ON public.email_templates AS RESTRICTIVE
  FOR SELECT TO authenticated USING (public.email_template_department_access(contexts, false));
CREATE POLICY email_template_department_insert ON public.email_templates AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (public.email_template_department_access(contexts, true));
CREATE POLICY email_template_department_update ON public.email_templates AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (public.email_template_department_access(contexts, true))
  WITH CHECK (public.email_template_department_access(contexts, true));
CREATE POLICY email_template_department_delete ON public.email_templates AS RESTRICTIVE
  FOR DELETE TO authenticated USING (public.email_template_department_access(contexts, true));
COMMIT;