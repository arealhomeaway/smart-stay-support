-- onboarding-home preflight: the budget columns must not exist yet; the save function must exist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='onboarding_projects'
             AND column_name IN ('dfy_furnishing_estimate','dfy_make_ready_estimate','budget_link','estimated_margin',
               'total_furnishing','total_repair_estimate','houzz_estimate_link','furnishing_change',
               'first_invoice_amount','second_invoice_amount','third_invoice_amount','final_repair_cost')) THEN
    RAISE EXCEPTION 'preflight: a budget column already exists';
  END IF;
  IF to_regprocedure('public.save_onboarding_project_details(uuid, jsonb)') IS NULL THEN
    RAISE EXCEPTION 'preflight: save_onboarding_project_details is missing';
  END IF;
END $$;
