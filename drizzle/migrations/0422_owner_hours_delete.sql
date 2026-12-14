-- Homeowner Delete on hours (Emily, Dec 14): any active program member removes any current entry
-- in the program. Removal archives the entry and every earlier version of it, so nothing is lost
-- and no older version comes back into the total. No owner notice or email is created.
CREATE OR REPLACE FUNCTION public.owner_delete_time_entry(_entry_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid:=auth.uid(); scope uuid; program public.owner_programs; target public.owner_time_entries;
  stamp timestamptz:=now(); ids uuid[];
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to delete hours.'; END IF;
  SELECT program_id INTO scope FROM public.owner_time_entries WHERE id=_entry_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'That entry is not available. Refresh and try again.'; END IF;
  -- The existing owner lock admits active program members only (primary and co-owners), with the demo gate.
  program:=private.lock_owner_time_program(scope,uid,false,false);
  PERFORM pg_advisory_xact_lock(hashtextextended('owner-time-correction:'||_entry_id::text,0));
  SELECT * INTO target FROM public.owner_time_entries WHERE id=_entry_id FOR UPDATE NOWAIT;
  IF NOT FOUND OR target.program_id IS DISTINCT FROM program.id OR target.is_demo IS DISTINCT FROM program.is_demo
     OR target.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'That entry is not available. Refresh and try again.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.owner_time_entries WHERE amends_entry_id=target.id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'This entry was already updated. Refresh to see the latest version.';
  END IF;
  WITH RECURSIVE chain AS (
    SELECT id, amends_entry_id FROM public.owner_time_entries WHERE id=target.id
    UNION SELECT e.id, e.amends_entry_id FROM public.owner_time_entries e JOIN chain c ON e.id=c.amends_entry_id
  ) SELECT array_agg(id) INTO ids FROM chain;
  UPDATE public.owner_time_entries SET archived_at=stamp, archived_by=uid, archive_reason='Deleted by homeowner'
   WHERE id=ANY(ids) AND archived_at IS NULL AND program_id=program.id;
  UPDATE public.owner_programs SET last_owner_activity_at=now() WHERE id=program.id;
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  VALUES(uid,'Homeowner','owner_time_entry_deleted','owner_time_entry',target.id,left(target.activity,200),'Homeowner deleted the entry',
    jsonb_build_object('entryDate',target.entry_date,'minutes',target.minutes,'activity',target.activity,'ownerUserId',target.owner_user_id,'createdAt',target.created_at),
    jsonb_build_object('archivedAt',stamp,'archivedBy',uid,'archivedIds',to_jsonb(ids)));
  RETURN jsonb_build_object('deletedEntryId',target.id,'archivedIds',to_jsonb(ids));
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'This entry is being updated. Refresh and try again.';
END $function$;
REVOKE ALL ON FUNCTION public.owner_delete_time_entry(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_delete_time_entry(uuid) TO authenticated;
