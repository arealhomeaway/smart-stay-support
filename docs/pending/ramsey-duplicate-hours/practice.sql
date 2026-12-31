-- Apply then restore on the live rows. The last line always raises, so nothing is saved.
DO $practice$
DECLARE a_line text; b_line text;
BEGIN
DECLARE
  prog constant uuid := 'c4f09fc4-7c10-4f35-964d-ed183d7691d7';
  owner_id constant uuid := '80c6e551-e370-4ab3-bdfd-1cd7f5c39448';
  staff_id constant uuid := '98bd6696-4018-4965-b645-0471c5ae3925';
  why constant text := 'Duplicate confirmed by owner';
  stamp constant timestamptz := now();
  n bigint; mins bigint; others text; saves text; badges text; notices bigint; emails bigint; chats bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('ramsey-duplicate-hours:'||prog::text,0));
  PERFORM 1 FROM public.owner_programs WHERE id=prog AND status='active' AND NOT is_demo AND archived_at IS NULL AND owner_user_id=owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'STOP: the Ramsey program changed'; END IF;

  CREATE TEMP TABLE _dup ON COMMIT DROP AS SELECT * FROM (VALUES
    ('b393fa03-3002-4a36-8f2b-19dedc8b1725'::uuid,DATE '2026-11-23',120,'Compare neighborhood, school and commute information for guests'),
    ('f46e3ad7-f3c8-481b-98de-ee0be71c3aee'::uuid,DATE '2026-11-23',20,'Create house notes for future guests'),
    ('4fa84fdb-15f4-4de7-9a11-127cc8d6b90b'::uuid,DATE '2026-11-24',210,'Build a referral contact list based on your personal connections'),
    ('316cc2cf-58e1-4ea0-a9a1-5623459038e0'::uuid,DATE '2026-11-24',90,'Draft a Facebook launch campaign'),
    ('fce7f92b-0cbb-4a35-9c1f-17424bda7a4a'::uuid,DATE '2026-11-24',60,'Draft an Instagram launch campaign'),
    ('e362050d-b36a-47e3-b594-cb1b0b1c203c'::uuid,DATE '2026-11-24',120,'Draft a property FAQ and talking points'),
    ('2676000a-66f3-4f26-ba65-b85e05ea4991'::uuid,DATE '2026-11-24',120,'Compare neighborhood, school and commute information for guests'),
    ('cc2f3842-5fa7-4683-a60a-ae55cfeb6c1f'::uuid,DATE '2026-11-24',15,'Create house notes for future guests')
  ) v(id,entry_date,minutes,opportunity);

  SELECT count(*),sum(e.minutes) INTO n,mins FROM public.owner_time_entries e WHERE e.program_id=prog AND e.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL);
  IF n<>72 OR mins<>7340 THEN RAISE EXCEPTION 'STOP: before is % entries, % minutes; expected 72 and 7340',n,mins; END IF;

  -- Each repeat is current, has no other version, and a current Nov 28 entry answers the same opportunity.
  SELECT count(*) INTO n FROM _dup d JOIN public.owner_time_entries e ON e.id=d.id
   WHERE e.program_id=prog AND e.owner_user_id=owner_id AND e.archived_at IS NULL AND e.entry_date=d.entry_date AND e.minutes=d.minutes
     AND e.amends_entry_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id)
     AND EXISTS (SELECT 1 FROM public.owner_work_saves s JOIN public.owner_time_entries k ON k.id=s.entry_id
       WHERE s.program_id=prog AND s.title=d.opportunity AND k.entry_date=DATE '2026-11-28' AND k.archived_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=k.id AND x.archived_at IS NULL));
  IF n<>8 THEN RAISE EXCEPTION 'STOP: only % of 8 repeats are as reviewed',n; END IF;

  CREATE TEMP TABLE _before ON COMMIT DROP AS SELECT e.id,to_jsonb(e) AS was FROM public.owner_time_entries e JOIN _dup d ON d.id=e.id;
  SELECT md5(string_agg(to_jsonb(e)::text,'|' ORDER BY e.id)) INTO others FROM public.owner_time_entries e WHERE e.program_id=prog AND e.id NOT IN (SELECT id FROM _dup);
  SELECT md5(string_agg(to_jsonb(s)::text,'|' ORDER BY s.id)) INTO saves FROM public.owner_work_saves s WHERE s.program_id=prog;
  SELECT md5(string_agg(to_jsonb(b)::text,'|' ORDER BY b.id)) INTO badges FROM public.owner_badges b WHERE b.program_id=prog;
  SELECT count(*) INTO notices FROM public.owner_notifications WHERE program_id=prog;
  SELECT count(*) INTO emails FROM public.email_log WHERE created_at>=stamp;
  SELECT count(*) INTO chats FROM public.home_chat_messages;

  UPDATE public.owner_time_entries e SET archived_at=stamp,archived_by=staff_id,archive_reason=why FROM _dup d WHERE e.id=d.id AND e.archived_at IS NULL;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>8 THEN RAISE EXCEPTION 'STOP: archived %, expected 8',n; END IF;

  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  SELECT staff_id,'Staff','owner_time_entry_deleted','owner_time_entry',e.id,left(e.activity,200),
    'The homeowner confirmed this repeats her Nov 28 entry. Removed at her request.',b.was,
    jsonb_build_object('archivedAt',stamp,'archivedBy',staff_id,'archivedIds',jsonb_build_array(e.id),'archiveReason',why,'opportunity',d.opportunity)
  FROM public.owner_time_entries e JOIN _before b ON b.id=e.id JOIN _dup d ON d.id=e.id;

  SELECT count(*),sum(e.minutes) INTO n,mins FROM public.owner_time_entries e WHERE e.program_id=prog AND e.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL);
  IF n<>64 OR mins<>6585 THEN RAISE EXCEPTION 'STOP: after is % entries, % minutes; expected 64 and 6585',n,mins; END IF;
  IF others IS DISTINCT FROM (SELECT md5(string_agg(to_jsonb(e)::text,'|' ORDER BY e.id)) FROM public.owner_time_entries e WHERE e.program_id=prog AND e.id NOT IN (SELECT id FROM _dup))
    THEN RAISE EXCEPTION 'STOP: another entry changed'; END IF;
  IF saves IS DISTINCT FROM (SELECT md5(string_agg(to_jsonb(s)::text,'|' ORDER BY s.id)) FROM public.owner_work_saves s WHERE s.program_id=prog)
    THEN RAISE EXCEPTION 'STOP: a saved link or file changed'; END IF;
  IF badges IS DISTINCT FROM (SELECT md5(string_agg(to_jsonb(b)::text,'|' ORDER BY b.id)) FROM public.owner_badges b WHERE b.program_id=prog)
    THEN RAISE EXCEPTION 'STOP: an achievement changed'; END IF;
  IF notices<>(SELECT count(*) FROM public.owner_notifications WHERE program_id=prog)
    OR emails<>(SELECT count(*) FROM public.email_log WHERE created_at>=stamp)
    OR chats<>(SELECT count(*) FROM public.home_chat_messages) THEN RAISE EXCEPTION 'STOP: a notice, email or chat message was created'; END IF;
END;
SELECT count(*)||' entries, '||sum(minutes)||' minutes' INTO a_line FROM public.owner_time_entries e WHERE program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7' AND archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL);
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
END;
SELECT count(*)||' entries, '||sum(minutes)||' minutes' INTO b_line FROM public.owner_time_entries e WHERE program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7' AND archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL);
RAISE EXCEPTION 'PRACTICE OK, rolled back. after apply: %; after restore: %; role %',a_line,b_line,current_user;
END $practice$;
