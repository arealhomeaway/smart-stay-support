-- Removes the Delete action only. Entries already deleted stay archived with their audit rows
-- (owner entries are never unarchived through undo).
DROP FUNCTION IF EXISTS public.owner_delete_time_entry(uuid);
