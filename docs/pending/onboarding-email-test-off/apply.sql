-- Staff onboarding emails go to each person. Owner updates stay held to the test inbox.
begin;
delete from app_settings where key = 'onboarding_email_test_inbox';
commit;
