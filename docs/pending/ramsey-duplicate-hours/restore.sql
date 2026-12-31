-- Brings the eight entries back. Use only if Emily or the homeowner asks for it. Everything saved with them was kept.
DO $restore$
DECLARE staff_id constant uuid := '98bd6696-4018-4965-b645-0471c5ae3925'; n bigint;
BEGIN
  CREATE TEMP TABLE _r ON COMMIT DROP AS SELECT e.id,to_jsonb(e) was FROM public.owner_time_entries e WHERE e.id IN (
    'b393fa03-3002-4a36-8f2b-19dedc8b1725','f46e3ad7-f3c8-481b-98de-ee0be71c3aee','4fa84fdb-15f4-4de7-9a11-127cc8d6b90b','316cc2cf-58e1-4ea0-a9a1-5623459038e0',
    'fce7f92b-0cbb-4a35-9c1f-17424bda7a4a','e362050d-b36a-47e3-b594-cb1b0b1c203c','2676000a-66f3-4f26-ba65-b85e05ea4991','cc2f3842-5fa7-4683-a60a-ae55cfeb6c1f')
    AND e.program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7' AND e.archived_by=staff_id AND e.archive_reason='Duplicate confirmed by owner';
  SELECT count(*) INTO n FROM _r;
  IF n<>8 THEN RAISE EXCEPTION 'STOP: % of 8 entries are archived as this change left them',n; END IF;
  UPDATE public.owner_time_entries e SET archived_at=NULL,archived_by=NULL,archive_reason=NULL FROM _r WHERE e.id=_r.id;
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  SELECT staff_id,'Staff','owner_time_entry_restored','owner_time_entry',e.id,left(e.activity,200),'Restored entries removed as repeats on Dec 31, 2026',_r.was,to_jsonb(e)
  FROM public.owner_time_entries e JOIN _r ON _r.id=e.id;
END $restore$;
