insert into app_settings(key, value) values ('onboarding_email_test_inbox', '{"email":"emily.jimenez@arealhomeaway.com"}'::jsonb)
on conflict (key) do update set value = excluded.value;
