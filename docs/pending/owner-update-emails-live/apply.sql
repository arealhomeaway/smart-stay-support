-- Homeowner closing updates go to real homeowners (portal + email) on their schedule.
-- Refuses if the staff test inbox has come back (it is the fallback test inbox) or a send is in flight.
begin;
do $$ begin
  if exists (select 1 from app_settings where key='onboarding_email_test_inbox') then raise exception 'onboarding_email_test_inbox is set again; stop'; end if;
  if exists (select 1 from owner_closing_updates where status='sending') then raise exception 'a send is in flight; retry later'; end if;
  if not exists (select 1 from app_settings where key='owner_update_test_inbox') then raise exception 'already applied'; end if;
end $$;
delete from app_settings where key = 'owner_update_test_inbox';
insert into audit_log(action, entity_type, entity_label, reason, before_value) values ('owner_update_emails_live.apply', 'app_settings', 'owner_update_test_inbox', 'Emily: Go live now', '{"email":"emily.jimenez@arealhomeaway.com"}'::jsonb);
commit;
