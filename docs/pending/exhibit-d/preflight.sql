-- Read only. Expect: no exhibit_d columns, no set_exhibit_d_option, onboarding_tasks has template_task_id and kind_settings.
SELECT column_name FROM information_schema.columns WHERE table_name='onboarding_projects' AND column_name LIKE 'exhibit_d%';
SELECT proname FROM pg_proc WHERE proname IN ('set_exhibit_d_option','exhibit_d_choice_required','onboarding_task_utility_role');
SELECT count(*) FROM information_schema.columns WHERE table_name='onboarding_tasks' AND column_name IN ('template_task_id','kind_settings');
