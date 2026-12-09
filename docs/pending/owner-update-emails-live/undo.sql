-- Restores the exact prior test inbox. Updates already sent to homeowners cannot be unsent.
insert into app_settings(key, value) values ('owner_update_test_inbox', '{"email":"emily.jimenez@arealhomeaway.com"}'::jsonb)
on conflict (key) do update set value = excluded.value;
