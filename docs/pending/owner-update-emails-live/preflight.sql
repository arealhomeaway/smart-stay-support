-- Read only. Must show: owner_update_test_inbox = Admin inbox; onboarding_email_test_inbox absent; no row in 'sending'.
select key, value from app_settings where key in ('owner_update_test_inbox','onboarding_email_test_inbox');
select status, count(*) from owner_closing_updates group by status;
select p.name, u.update_no, u.send_at from owner_closing_updates u join properties p on p.id=u.property_id
 where u.status='scheduled' order by u.send_at;
