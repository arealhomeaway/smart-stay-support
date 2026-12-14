-- Apply only Emily's Dec 14 owner-confirmed corrections and eight written-list entries for Cassidy Loutos.
-- One atomic statement. Nothing is deleted; no owner notification or email writer is called.
DO $apply$
DECLARE
  prog constant uuid := '9fdad6ba-a752-458f-9ac6-b7a33193607c';
  owner_id constant uuid := 'd482ef9c-e23c-44b9-b9fa-e06c274aa8c9';
  staff_id constant uuid := '98bd6696-4018-4965-b645-0471c5ae3925';
  home_id constant uuid := 'cef6cc5e-9c71-4110-9261-6165c75d1adc';
  staff_source constant text := 'Entered by staff on the owner''s behalf from her written list';
  stamp constant timestamptz := now();
  n bigint;
  mins bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('cassidy-hours-dec14:' || prog::text, 0));

  IF NOT EXISTS (SELECT 1 FROM public.owner_programs o WHERE o.id=prog AND o.status='active' AND NOT o.is_demo AND o.owner_user_id=owner_id) THEN
    RAISE EXCEPTION 'STOP: Cassidy program changed or is not active';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_program_properties opp JOIN public.properties h ON h.id=opp.property_id JOIN public.owner_programs o ON o.id=opp.program_id
    WHERE opp.program_id=prog AND opp.property_id=home_id AND opp.inclusion_status='included' AND opp.archived_at IS NULL
      AND NOT opp.is_demo AND h.archived_at IS NULL AND NOT h.is_demo AND h.owner_record_id=o.owner_record_id) THEN
    RAISE EXCEPTION 'STOP: the included home changed';
  END IF;
  SELECT count(*) INTO n FROM public.owner_time_entries WHERE program_id=prog;
  IF n <> 13 THEN RAISE EXCEPTION 'STOP: % stored entries, expected 13', n; END IF;
  SELECT count(*),sum(minutes) INTO n,mins FROM public.owner_time_entries e
    WHERE e.program_id=prog AND e.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL);
  IF n <> 8 OR mins <> 740 THEN RAISE EXCEPTION 'STOP: before total is % entries and % minutes, expected 8 and 740', n,mins; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.owner_time_entries WHERE id='eba50c39-7639-4a17-bf6b-30c8a912123b' AND program_id=prog
    AND entry_date=DATE '2026-12-05' AND minutes=60 AND archived_at IS NULL
    AND activity='Niko reviewed the floor plan and furniture plan in the adobe sheet. Additionally, he is researching items that should go in the house for a remote work station..') THEN
    RAISE EXCEPTION 'STOP: the Dec 5 duplicate changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_time_entries WHERE id='6873147c-d111-4a29-ae97-3e33f176e61b' AND program_id=prog
    AND entry_date=DATE '2026-12-01' AND minutes=60 AND amends_entry_id='97b80de3-7c21-4f47-b40c-fa1408c5f12b' AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'STOP: the Dec 1 floor-plan entry changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_time_entries WHERE id='c3b6a375-d73a-4979-90bc-121d4ce88dbd' AND program_id=prog
    AND entry_date=DATE '2026-12-01' AND minutes=60 AND archived_at IS NULL
    AND activity='Cassidy reviewed the mood board design, researched the general pricing of the furniture to be installed, and then approved the mood board with the property manager.') THEN
    RAISE EXCEPTION 'STOP: the original mood-board entry changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_time_entries WHERE id='97b80de3-7c21-4f47-b40c-fa1408c5f12b' AND program_id=prog
    AND amends_entry_id='c3b6a375-d73a-4979-90bc-121d4ce88dbd' AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'STOP: the overwritten middle version changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_time_entries e WHERE e.id='d1c5cd1e-5722-4ac8-8993-543ec761a36e' AND e.program_id=prog
    AND e.entry_date=DATE '2026-12-01' AND e.minutes=20 AND e.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL)) THEN
    RAISE EXCEPTION 'STOP: the estimate entry changed';
  END IF;

  CREATE TEMP TABLE _written ON COMMIT DROP AS
  SELECT * FROM (VALUES
    (1,'06e9b6ea-418b-455f-b04a-4497ba669606'::uuid,DATE '2026-12-08',30,'Phone Call with the ATT People to get everything set up. Talked with Simeon and texted back and forth the ARHA people.'),
    (2,'0c1a4b59-d6fa-48e4-9847-4147bda13e6a'::uuid,DATE '2026-12-10',20,'Called & LVM to ARHA & Spoke with Iveth about furniture progress, listing progress, etc., also drafted & sent email'),
    (3,'566919d9-39ad-46b1-9e20-12917d1434a5'::uuid,DATE '2026-12-10',60,'Set Up the Trash & Typed Up Document with all Utility Information for ARHA (logged into all accounts as well)'),
    (4,'c2bc9fd0-058c-4a63-9ed1-fbf85b6756b1'::uuid,DATE '2026-12-11',30,'Reviewed the Payment Authorization from ARHA & Inputted Bank Information'),
    (5,'333410c8-afd6-4772-a310-301a8a08a9ae'::uuid,DATE '2026-12-11',60,'Review Videos Discussing Air BNB Policies, took notes'),
    (6,'60f9fdef-5e4f-4d02-8773-7e2db4a20ee9'::uuid,DATE '2026-12-14',20,'Reviewing Hensen Square HOA Information-inputted information in the contract'),
    (7,'3243c8f6-815d-4bf3-bf56-dd7af69ab483'::uuid,DATE '2026-12-14',30,'Reviewed the ARHA contract and W9 and signed, typed up an email to Emily'),
    (8,'0de01332-a682-4dfe-a9c2-c5bc7afde4e9'::uuid,DATE '2026-12-14',15,'Emailed Emily regarding booking a meeting and a couple questions in response to her email.')
  ) AS v(n,id,entry_date,minutes,activity);

  IF EXISTS (SELECT 1 FROM public.owner_time_entries WHERE id IN
    ('d00319c4-7207-4167-a272-85defaad5805','eb6701b6-18e6-460c-ad89-67491995ca21')
    OR id IN (SELECT id FROM _written)) THEN
    RAISE EXCEPTION 'STOP: a package ID already exists';
  END IF;
  IF EXISTS (SELECT 1 FROM public.owner_time_entries WHERE program_id=prog AND correction_reason=staff_source) THEN
    RAISE EXCEPTION 'STOP: staff written-list entries already exist';
  END IF;

  CREATE TEMP TABLE _before ON COMMIT DROP AS
  SELECT id,to_jsonb(e) AS row FROM public.owner_time_entries e WHERE e.id IN
    ('eba50c39-7639-4a17-bf6b-30c8a912123b','97b80de3-7c21-4f47-b40c-fa1408c5f12b',
     'c3b6a375-d73a-4979-90bc-121d4ce88dbd','d1c5cd1e-5722-4ac8-8993-543ec761a36e');

  -- These staff writes use the same retained-row amendment/archive shape as the canonical owner actions.
  -- Only the two live writer-identity guards are paused inside this transaction; all validation,
  -- immutable-content, report-invalidation and correction pace-hold triggers remain active.
  ALTER TABLE public.owner_time_entries DISABLE TRIGGER owner_time_write_guard;
  ALTER TABLE public.owner_program_events DISABLE TRIGGER owner_time_event_write_guard;

  UPDATE public.owner_time_entries SET archived_at=stamp,archived_by=staff_id,archive_reason='Duplicate confirmed by owner'
    WHERE id='eba50c39-7639-4a17-bf6b-30c8a912123b';
  UPDATE public.owner_time_entries SET archived_at=stamp,archived_by=staff_id,
      archive_reason='Owner-confirmed correction: restore the overwritten mood board entry and retain the later floor-plan entry'
    WHERE id='97b80de3-7c21-4f47-b40c-fa1408c5f12b';

  INSERT INTO public.owner_time_entries(id,program_id,owner_user_id,phase,entry_date,minutes,activity,activity_category,output,
    decision_outcome,materials_reviewed,attachment_path,attachment_paths,comments,review_id,ticket_id,amends_entry_id,
    correction_reason,review_status,attested,is_demo,owner_update_revision)
  SELECT 'd00319c4-7207-4167-a272-85defaad5805',o.program_id,o.owner_user_id,o.phase,DATE '2026-12-02',60,
    'Cassidy reviewed the mood board design, researched the general pricing of the furniture to be installed, and then approved the mood board with the property manager.',
    o.activity_category,o.output,o.decision_outcome,o.materials_reviewed,o.attachment_path,o.attachment_paths,o.comments,o.review_id,o.ticket_id,o.id,
    'Owner-confirmed correction','submitted',true,o.is_demo,o.owner_update_revision
  FROM public.owner_time_entries o WHERE o.id='c3b6a375-d73a-4979-90bc-121d4ce88dbd';
  INSERT INTO public.owner_time_entry_properties(entry_id,property_id)
    SELECT 'd00319c4-7207-4167-a272-85defaad5805',property_id FROM public.owner_time_entry_properties WHERE entry_id='c3b6a375-d73a-4979-90bc-121d4ce88dbd';

  INSERT INTO public.owner_time_entries(id,program_id,owner_user_id,phase,entry_date,minutes,activity,activity_category,output,
    decision_outcome,materials_reviewed,attachment_path,attachment_paths,comments,review_id,ticket_id,amends_entry_id,
    correction_reason,review_status,attested,is_demo,owner_update_revision)
  SELECT 'eb6701b6-18e6-460c-ad89-67491995ca21',o.program_id,o.owner_user_id,o.phase,DATE '2026-12-02',30,o.activity,
    o.activity_category,o.output,o.decision_outcome,o.materials_reviewed,o.attachment_path,o.attachment_paths,o.comments,o.review_id,o.ticket_id,o.id,
    'Owner-confirmed correction','submitted',true,o.is_demo,o.owner_update_revision
  FROM public.owner_time_entries o WHERE o.id='d1c5cd1e-5722-4ac8-8993-543ec761a36e';
  INSERT INTO public.owner_time_entry_properties(entry_id,property_id)
    SELECT 'eb6701b6-18e6-460c-ad89-67491995ca21',property_id FROM public.owner_time_entry_properties WHERE entry_id='d1c5cd1e-5722-4ac8-8993-543ec761a36e';

  INSERT INTO public.owner_time_entries(id,program_id,owner_user_id,phase,entry_date,minutes,activity,attachment_paths,
    correction_reason,review_status,attested,is_demo)
  SELECT w.id,prog,owner_id,'ongoing',w.entry_date,w.minutes,w.activity,'[]'::jsonb,staff_source,'submitted',true,false FROM _written w;
  INSERT INTO public.owner_time_entry_properties(entry_id,property_id) SELECT id,home_id FROM _written;

  INSERT INTO public.owner_program_events(program_id,entry_id,kind,summary,actor_id,actor_label,previous_value,new_value,reason,detail)
  SELECT prog,'d00319c4-7207-4167-a272-85defaad5805','time_entry','Owner-confirmed correction: '||e.activity,staff_id,'Staff','60',e.minutes::text,
    'Owner-confirmed correction',jsonb_build_object('correctionOf',e.amends_entry_id,'changed',jsonb_build_array('date','description'),'enteredByStaff',true,'source','owner_confirmed_correction')
  FROM public.owner_time_entries e WHERE e.id='d00319c4-7207-4167-a272-85defaad5805';
  INSERT INTO public.owner_program_events(program_id,entry_id,kind,summary,actor_id,actor_label,previous_value,new_value,reason,detail)
  SELECT prog,'eb6701b6-18e6-460c-ad89-67491995ca21','time_entry','Owner-confirmed correction: '||e.activity,staff_id,'Staff','20',e.minutes::text,
    'Owner-confirmed correction',jsonb_build_object('correctionOf',e.amends_entry_id,'changed',jsonb_build_array('date','time'),'enteredByStaff',true,'source','owner_confirmed_correction')
  FROM public.owner_time_entries e WHERE e.id='eb6701b6-18e6-460c-ad89-67491995ca21';
  INSERT INTO public.owner_program_events(program_id,entry_id,kind,summary,actor_id,actor_label,new_value,reason,detail)
  SELECT prog,w.id,'time_entry',w.minutes||' minutes entered by staff from the owner''s written list: '||w.activity,
    staff_id,'Staff',w.minutes::text,staff_source,
    jsonb_build_object('propertyIds',jsonb_build_array(home_id),'phase','ongoing','enteredByStaff',true,'source','owner_written_list','writtenListOrder',w.n)
  FROM _written w;

  UPDATE public.owner_programs SET last_owner_activity_at=stamp WHERE id=prog;
  UPDATE public.owner_program_properties SET last_owner_activity_at=stamp WHERE program_id=prog AND property_id=home_id;

  ALTER TABLE public.owner_time_entries ENABLE TRIGGER owner_time_write_guard;
  ALTER TABLE public.owner_program_events ENABLE TRIGGER owner_time_event_write_guard;

  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  SELECT staff_id,'Staff','owner_time_entry.cassidy_20261214_archive','owner_time_entry',e.id,'Cassidy Loutos hours',e.archive_reason,
    (SELECT b.row FROM _before b WHERE b.id=e.id),to_jsonb(e)
  FROM public.owner_time_entries e WHERE e.id IN ('eba50c39-7639-4a17-bf6b-30c8a912123b','97b80de3-7c21-4f47-b40c-fa1408c5f12b');
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  SELECT staff_id,'Staff','owner_time_entry.cassidy_20261214_correction','owner_time_entry',e.id,'Cassidy Loutos hours',e.correction_reason,
    (SELECT b.row FROM _before b WHERE b.id=e.amends_entry_id),to_jsonb(e)
  FROM public.owner_time_entries e WHERE e.id IN ('d00319c4-7207-4167-a272-85defaad5805','eb6701b6-18e6-460c-ad89-67491995ca21');
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,after_value)
  SELECT staff_id,'Staff','owner_time_entry.cassidy_20261214_staff_entry','owner_time_entry',e.id,'Cassidy Loutos hours',staff_source,to_jsonb(e)
  FROM public.owner_time_entries e JOIN _written w ON w.id=e.id;

  SELECT count(*) INTO n FROM public.owner_time_entries WHERE program_id=prog;
  IF n <> 23 THEN RAISE EXCEPTION 'STOP: after apply % stored entries, expected 23',n; END IF;
  SELECT count(*),sum(minutes) INTO n,mins FROM public.owner_time_entries e
    WHERE e.program_id=prog AND e.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL);
  IF n <> 16 OR mins <> 1015 THEN RAISE EXCEPTION 'STOP: after total is % entries and % minutes, expected 16 and 1015',n,mins; END IF;
  IF (SELECT count(*) FROM _written)=0 OR (SELECT sum(minutes) FROM _written)<>265 THEN RAISE EXCEPTION 'STOP: written-list subtotal changed'; END IF;
  IF EXISTS (SELECT 1 FROM _written w JOIN public.owner_time_entries e ON e.id=w.id
    WHERE e.entry_date IS DISTINCT FROM w.entry_date OR e.minutes IS DISTINCT FROM w.minutes OR e.activity IS DISTINCT FROM w.activity
      OR e.correction_reason IS DISTINCT FROM staff_source OR e.owner_user_id IS DISTINCT FROM owner_id OR e.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'STOP: a written-list entry does not match';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_time_entries WHERE id='6873147c-d111-4a29-ae97-3e33f176e61b' AND archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id='6873147c-d111-4a29-ae97-3e33f176e61b' AND x.archived_at IS NULL)) THEN
    RAISE EXCEPTION 'STOP: the retained Dec 1 floor-plan entry is not current';
  END IF;
  IF EXISTS (SELECT 1 FROM public.owner_time_entries WHERE program_id=prog AND correction_reason=staff_source AND entry_date=DATE '2026-12-05') THEN
    RAISE EXCEPTION 'STOP: the excluded Dec 5 utilities line was added';
  END IF;
  IF (SELECT count(*) FROM public.owner_program_events WHERE program_id=prog AND actor_id=staff_id AND created_at=stamp) <> 10 THEN
    RAISE EXCEPTION 'STOP: traceable program event count differs from 10';
  END IF;
  IF (SELECT count(*) FROM public.audit_log WHERE actor_id=staff_id AND action LIKE 'owner_time_entry.cassidy_20261214%' AND created_at >= stamp) <> 12 THEN
    RAISE EXCEPTION 'STOP: audit count differs from 12';
  END IF;
  IF EXISTS (SELECT 1 FROM public.owner_notifications WHERE program_id=prog AND created_at >= stamp)
    OR EXISTS (SELECT 1 FROM public.email_log WHERE entity_id IN (SELECT id FROM _written)) THEN
    RAISE EXCEPTION 'STOP: an owner notice or email was created';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE
    (tgrelid='public.owner_time_entries'::regclass AND tgname='owner_time_write_guard' AND tgenabled='O')
    OR (tgrelid='public.owner_program_events'::regclass AND tgname='owner_time_event_write_guard' AND tgenabled='O')) <> 2 THEN
    RAISE EXCEPTION 'STOP: a write guard was not restored';
  END IF;
END $apply$;
