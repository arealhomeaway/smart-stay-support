-- Nothing is deleted: stop presenting the field for new writes while retaining saved choices.
COMMENT ON COLUMN public.profiles.preferred_contact_method IS 'DEPRECATED after team-profiles undo; saved choices retained for history and possible restoration.';
