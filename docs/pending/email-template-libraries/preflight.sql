-- Must return no mixed or unknown-context templates. Do not rewrite them silently.
SELECT id,name,contexts FROM public.email_templates
WHERE contexts IS NULL OR cardinality(contexts)=0 OR NOT (
  contexts <@ ARRAY['onboarding_task']::text[] OR
  contexts <@ ARRAY['ticket','work_order','property','direct_booking']::text[]
);
SELECT policyname,roles,cmd,permissive,qual,with_check FROM pg_policies WHERE tablename='email_templates';
SELECT id,name,audience,contexts,subject,body,active,created_by,updated_by,created_at,updated_at
FROM public.email_templates ORDER BY id;