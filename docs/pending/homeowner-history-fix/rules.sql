-- homeowner-history-fix, part 1: rules. Apply only after "Approved: apply homeowner-history-fix".
-- Three new private helpers, one new guarded reader, and three existing functions changed. No row is changed.
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.owner_update_time_entry(uuid,jsonb)'::regprocedure))<>'b8195a0c5ea91694bfe590db9313f969'
  OR md5(pg_get_functiondef('public.save_owner_card_work(jsonb)'::regprocedure))<>'6bb9fa6f14ad4ce347cda0737856126f'
  OR md5(pg_get_functiondef('public.read_owner_work_history(uuid)'::regprocedure))<>'14d8d4931d66a4a51c048b781a43a561' THEN
  RAISE EXCEPTION 'STOP: a homeowner history function changed since this was prepared.';
 END IF;
END $pre$;

-- The saved opportunity, links and files for an entry: its own, else the closest earlier version's.
CREATE FUNCTION private.owner_entry_saved_work(_entry uuid) RETURNS SETOF public.owner_work_saves
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 WITH RECURSIVE v AS (
  SELECT e.id,e.amends_entry_id,0 AS d FROM public.owner_time_entries e WHERE e.id=_entry
  UNION ALL SELECT o.id,o.amends_entry_id,v.d+1 FROM public.owner_time_entries o JOIN v ON o.id=v.amends_entry_id
 ) SELECT s.* FROM v JOIN public.owner_work_saves s ON s.entry_id=v.id ORDER BY v.d,s.saved_at DESC LIMIT 1
$function$;

-- Files sent with an entry or any earlier version of it, each once, with where to open it.
CREATE FUNCTION private.owner_entry_files(_entry uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 WITH RECURSIVE v AS (
  SELECT e.id,e.amends_entry_id,e.attachment_paths,e.attachment_path,e.archived_at,0 AS d FROM public.owner_time_entries e WHERE e.id=_entry
  UNION ALL SELECT o.id,o.amends_entry_id,o.attachment_paths,o.attachment_path,o.archived_at,v.d+1 FROM public.owner_time_entries o JOIN v ON o.id=v.amends_entry_id
 ), p AS (
  SELECT DISTINCT ON (x.path) v.id,v.d,x.path,x.n FROM v CROSS JOIN LATERAL jsonb_array_elements_text(
   CASE WHEN jsonb_typeof(v.attachment_paths)='array' AND jsonb_array_length(v.attachment_paths)>0 THEN v.attachment_paths
        WHEN v.attachment_path IS NOT NULL THEN jsonb_build_array(v.attachment_path) ELSE '[]'::jsonb END) WITH ORDINALITY x(path,n)
  WHERE v.archived_at IS NULL ORDER BY x.path,v.d
 ) SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',id,'index',n-1,'path',path) ORDER BY d,n),'[]'::jsonb) FROM p
$function$;

-- What the homeowner was asked, from the same homeowner-facing text the opportunity shows.
CREATE FUNCTION private.owner_work_asked(_card uuid,_review uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT nullif(btrim(coalesce(
  (SELECT l.what_text FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards l ON l.id=pc.card_id WHERE pc.id=_card LIMIT 1),
  (SELECT coalesce(nullif(btrim(r.business_question),''),r.recommendation) FROM public.owner_reviews r WHERE r.id=_card),
  (SELECT w.owner_content->>'what' FROM public.work_items w WHERE w.id=_card),
  (SELECT l.what_text FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards l ON l.id=pc.card_id WHERE pc.owner_review_id=_review LIMIT 1),
  (SELECT coalesce(nullif(btrim(r.business_question),''),r.recommendation) FROM public.owner_reviews r WHERE r.id=_review)
 )),'')
$function$;
REVOKE ALL ON FUNCTION private.owner_entry_saved_work(uuid),private.owner_entry_files(uuid),private.owner_work_asked(uuid,uuid) FROM PUBLIC,anon,authenticated;

-- Lets a homeowner open a file sent with their own hours. Until now only staff could read the row behind it.
CREATE FUNCTION public.owner_entry_file_path(_entry uuid,_index integer) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE e public.owner_time_entries; paths jsonb;
BEGIN
 SELECT * INTO e FROM public.owner_time_entries WHERE id=_entry AND archived_at IS NULL;
 IF NOT FOUND OR auth.uid() IS NULL
  OR NOT (coalesce(private.owner_program_readable(auth.uid(),e.program_id,false),false) OR private.is_staff(auth.uid()))
  OR (private.is_synthetic_account() AND NOT e.is_demo) THEN
  RAISE EXCEPTION 'That file is no longer on file.' USING ERRCODE='42501';
 END IF;
 paths:=CASE WHEN jsonb_typeof(e.attachment_paths)='array' AND jsonb_array_length(e.attachment_paths)>0 THEN e.attachment_paths
  WHEN e.attachment_path IS NOT NULL THEN jsonb_build_array(e.attachment_path) ELSE '[]'::jsonb END;
 RETURN paths->>greatest(0,coalesce(_index,0));
END $function$;
REVOKE ALL ON FUNCTION public.owner_entry_file_path(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.owner_entry_file_path(uuid,integer) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.owner_update_time_entry(_entry_id uuid, _change jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); original public.owner_time_entries; program public.owner_programs; review public.owner_reviews;
  scope uuid; new_id uuid; mode text; act text; day date; mins integer; note text; paths jsonb; old_paths jsonb; added jsonb; p text;
  comments text; reason text; changed text[] := '{}'; label text; home uuid; kept public.owner_work_saves;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to change your hours.'; END IF;
  IF _change IS NULL OR jsonb_typeof(_change) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Your change could not be read. Try again.'; END IF;
  mode := coalesce(_change->>'mode', 'edit');
  IF mode NOT IN ('edit', 'add') THEN RAISE EXCEPTION 'Your change could not be read. Try again.'; END IF;
  SELECT program_id INTO scope FROM public.owner_time_entries WHERE id = _entry_id AND owner_user_id = uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'That entry is not available to you.'; END IF;
  program := private.lock_owner_time_program(scope, uid, false, false);
  IF NOT pg_try_advisory_xact_lock(hashtextextended('owner-time-correction:' || _entry_id::text, 0)) THEN
    RAISE EXCEPTION 'This entry is being changed. Refresh and try again.';
  END IF;
  SELECT * INTO original FROM public.owner_time_entries WHERE id = _entry_id FOR UPDATE NOWAIT;
  IF NOT FOUND OR original.program_id IS DISTINCT FROM program.id OR original.owner_user_id IS DISTINCT FROM uid
     OR original.is_demo IS DISTINCT FROM program.is_demo THEN RAISE EXCEPTION 'The entry changed. Refresh and try again.'; END IF;
  IF EXISTS (SELECT 1 FROM public.owner_time_entries WHERE amends_entry_id = original.id AND archived_at IS NULL) THEN
    -- Double save guard (Nov 21): a second click on Save finds her change already on file.
    IF private.owner_time_recent_repeat(program.id, uid,
         CASE WHEN mode = 'edit' THEN coalesce(nullif(_change->>'entryDate', '')::date, original.entry_date) ELSE original.entry_date END,
         CASE WHEN mode = 'edit' THEN coalesce(nullif(_change->>'minutes', '')::integer, original.minutes) ELSE original.minutes END,
         CASE WHEN mode = 'edit' THEN btrim(coalesce(_change->>'activity', original.activity)) ELSE original.activity END,
         _change->>'note', original.id) THEN
      RAISE EXCEPTION 'Already saved.';
    END IF;
    RAISE EXCEPTION 'This entry was already updated. Refresh to see the latest version.';
  END IF;

  old_paths := CASE WHEN jsonb_typeof(original.attachment_paths) = 'array' AND jsonb_array_length(original.attachment_paths) > 0 THEN original.attachment_paths
                    WHEN original.attachment_path IS NOT NULL THEN jsonb_build_array(original.attachment_path)
                    ELSE '[]'::jsonb END;
  -- Files are only added: every file she sent before stays with the entry.
  added := coalesce(_change->'addPaths', '[]'::jsonb);
  IF jsonb_typeof(added) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'One of the files could not be recorded. Try again.'; END IF;
  FOR p IN SELECT jsonb_array_elements_text(added) LOOP
    IF p IS NULL OR length(p) NOT BETWEEN 1 AND 400 OR old_paths ? p
       OR left(p, length('owner_participation/' || program.id::text || '/')) <> 'owner_participation/' || program.id::text || '/' THEN
      RAISE EXCEPTION 'One of the files could not be recorded. Try again.';
    END IF;
  END LOOP;
  paths := old_paths || added;
  IF jsonb_array_length(paths) > 10 THEN RAISE EXCEPTION 'Attach at most ten files to one entry.'; END IF;

  IF mode = 'edit' THEN
    act := btrim(coalesce(_change->>'activity', original.activity));
    day := coalesce(nullif(_change->>'entryDate', '')::date, original.entry_date);
    mins := coalesce(nullif(_change->>'minutes', '')::integer, original.minutes);
  ELSE
    act := original.activity; day := original.entry_date; mins := original.minutes;
  END IF;
  note := nullif(btrim(coalesce(_change->>'note', '')), '');
  IF mins IS NULL OR mins<0 OR mins>1440 OR (mins=0 AND coalesce(_change->>'allowZero','')<>'true') THEN RAISE EXCEPTION 'Enter the time you spent, up to 24 hours.'; END IF;
  IF length(coalesce(act, '')) < 3 THEN RAISE EXCEPTION 'What did you do? needs at least 3 characters.'; END IF;
  IF length(act) > 2000 THEN RAISE EXCEPTION 'What did you do? can be up to 2,000 characters.'; END IF;
  IF day IS NULL OR NOT isfinite(day) OR day > private.business_today() THEN RAISE EXCEPTION 'Choose a date no later than today.'; END IF;
  IF note IS NOT NULL AND length(note) > 1000 THEN RAISE EXCEPTION 'Keep your note under 1,000 characters.'; END IF;
  IF original.review_id IS NOT NULL THEN
    SELECT * INTO review FROM public.owner_reviews WHERE id = original.review_id;
    IF FOUND AND review.available_from IS NOT NULL AND day < review.available_from::date THEN
      RAISE EXCEPTION 'Choose a date on or after the day this was sent to you.';
    END IF;
  END IF;

  IF mins IS DISTINCT FROM original.minutes THEN changed := array_append(changed, 'time'); END IF;
  IF day IS DISTINCT FROM original.entry_date THEN changed := array_append(changed, 'date'); END IF;
  IF act IS DISTINCT FROM original.activity THEN changed := array_append(changed, 'description'); END IF;
  IF note IS NOT NULL THEN changed := array_append(changed, 'note'); END IF;
  IF paths IS DISTINCT FROM old_paths THEN changed := array_append(changed, 'files'); END IF;
  IF cardinality(changed) = 0 THEN
    RAISE EXCEPTION '%', CASE WHEN mode = 'add' THEN 'Add a note or a file first.' ELSE 'Nothing changed.' END;
  END IF;

  -- Double save guard (Nov 21): the same date, minutes and description saved in the last 10 minutes
  -- (other than this entry and the versions before it) is already on file.
  IF private.owner_time_recent_repeat(program.id, uid, day, mins, act, note, original.id) THEN
    RAISE EXCEPTION 'Already saved.';
  END IF;
  comments := original.comments;
  IF note IS NOT NULL THEN
    comments := concat_ws(E'\n\n', nullif(comments, ''), 'Added ' || to_char(private.business_today(), 'Mon FMDD') || ': ' || note);
  END IF;
  IF length(coalesce(comments, '')) > 4000 THEN RAISE EXCEPTION 'This entry has too many notes. Start a new entry instead.'; END IF;
  reason := CASE WHEN mode = 'add' THEN 'Homeowner added more' ELSE 'Homeowner edited the entry' END;

  INSERT INTO public.owner_time_entries(program_id, owner_user_id, phase, entry_date, minutes, activity, activity_category, output,
      decision_outcome, materials_reviewed, attachment_path, attachment_paths, comments, review_id, ticket_id, amends_entry_id,
      correction_reason, review_status, attested, is_demo)
  VALUES (original.program_id, original.owner_user_id, original.phase, day, mins, act, original.activity_category, original.output,
      original.decision_outcome, original.materials_reviewed, paths->>0, paths, comments, original.review_id, original.ticket_id, original.id,
      reason, 'submitted', true, original.is_demo)
  RETURNING id INTO new_id;
  INSERT INTO public.owner_time_entry_properties(entry_id, property_id)
    SELECT new_id, property_id FROM public.owner_time_entry_properties WHERE entry_id = original.id ORDER BY property_id;
  -- Every edit keeps the opportunity, links and files saved with the entry. The full save form writes
  -- its own receipt first in this same transaction (not yet tied to an entry); then nothing is copied.
  IF NOT EXISTS (SELECT 1 FROM public.owner_work_saves s WHERE s.program_id = program.id AND s.actor_id = uid
                   AND s.entry_id IS NULL AND s.saved_at = transaction_timestamp()) THEN
    SELECT * INTO kept FROM private.owner_entry_saved_work(original.id);
    IF kept.id IS NOT NULL THEN
      INSERT INTO public.owner_work_saves(id, program_id, actor_id, source, card_id, title, entry_id, field_values, files, property_ids, supersedes, flagged, work_date)
      VALUES (gen_random_uuid(), kept.program_id, uid, kept.source, kept.card_id, kept.title, new_id,
        kept.field_values || jsonb_build_object('activity', act), kept.files, kept.property_ids, kept.id, kept.flagged, day);
    END IF;
  END IF;
  SELECT property_id INTO home FROM public.owner_time_entry_properties WHERE entry_id = new_id ORDER BY property_id LIMIT 1;
  UPDATE public.owner_programs SET last_owner_activity_at = now() WHERE id = program.id;
  INSERT INTO public.owner_program_events(program_id, entry_id, review_id, kind, summary, actor_id, previous_value, new_value, reason, detail)
  VALUES (program.id, new_id, original.review_id, 'time_entry', reason || ': ' || act, uid, original.minutes::text, mins::text, reason,
    jsonb_build_object('correctionOf', original.id, 'homeownerUpdate', true, 'changed', to_jsonb(changed),
      'wasReviewed', original.reviewed_at IS NOT NULL, 'attachmentCount', jsonb_array_length(paths),
      'propertyIds', coalesce((SELECT jsonb_agg(property_id ORDER BY property_id) FROM public.owner_time_entry_properties WHERE entry_id = new_id), '[]'::jsonb)));
  label := to_char(day, 'Mon FMDD');
  PERFORM private.record_homeowner_update(program.id, home, 'hours', new_id, 'Hours on ' || label, NULL,
    reason || ' for ' || label || ': ' || left(act, 200),
    CASE WHEN mode = 'add' THEN 'I added more to my hours for ' ELSE 'I updated my hours for ' END || label || ': ' || left(act, 200) || '.');
  RETURN new_id;
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'The program or entry is being updated. Refresh and try again.';
END $function$
;

CREATE OR REPLACE FUNCTION public.save_owner_card_work(_save jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
DECLARE uid uuid:=auth.uid(); prog public.owner_programs; pc public.ao_home_plan_cards; r public.owner_reviews;
 w public.work_items; ap public.approvals; old public.owner_work_saves; receipt public.owner_work_saves;
 sid uuid:=(_save->>'saveKey')::uuid; pid uuid:=(_save->>'programId')::uuid;
 card uuid:=nullif(_save->>'cardId','')::uuid; src text:=coalesce(_save->>'source','work');
 eid uuid; rid uuid; mins integer:=coalesce((_save->>'minutes')::integer,0);
 vals jsonb:=coalesce(_save->'values','{}'::jsonb); paths jsonb:=coalesce(_save->'paths','[]'::jsonb);
 files jsonb:=coalesce(_save->'files','[]'::jsonb); homes uuid[]; act text:=coalesce(_save->>'activity','');
 phase text; title text:='Added work'; issue boolean:=false; tmp uuid; old_entry uuid; entry_day date; kept_card uuid;
BEGIN
 prog:=private.lock_owner_time_program(pid,uid,false,card IS NULL);
 PERFORM pg_advisory_xact_lock(hashtextextended('owner-work-save:'||sid::text,0));
 SELECT * INTO receipt FROM public.owner_work_saves WHERE id=sid;
 IF FOUND THEN
  IF receipt.actor_id IS DISTINCT FROM uid OR receipt.program_id IS DISTINCT FROM pid THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  RETURN receipt.id;
 END IF;
 homes:=ARRAY(SELECT jsonb_array_elements_text(coalesce(_save->'propertyIds','[]'::jsonb))::uuid);
 IF card IS NOT NULL THEN
  IF src='plan' THEN
   SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=card AND program_id=pid FOR UPDATE;
   IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,pc.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   rid:=pc.owner_review_id; homes:=ARRAY[pc.property_id];
   SELECT c.title INTO title FROM public.ao_library_cards c WHERE c.id=pc.card_id;
  ELSIF src='review' THEN
   SELECT * INTO r FROM public.owner_reviews WHERE id=card AND program_id=pid FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   rid:=r.id; title:=r.title;
  ELSIF src='opportunity' THEN
   SELECT * INTO w FROM public.work_items WHERE id=card;
   IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,w.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   title:=w.title; homes:=ARRAY[w.property_id];
  ELSIF src IN ('approval','action') THEN
   SELECT * INTO ap FROM public.approvals WHERE id=card;
   IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,ap.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   title:=ap.title; homes:=ARRAY[ap.property_id];
  END IF;
 END IF;
 IF nullif(_save->>'editSaveId','') IS NOT NULL THEN
  SELECT * INTO old FROM public.owner_work_saves WHERE id=(_save->>'editSaveId')::uuid FOR UPDATE;
  IF NOT FOUND OR old.actor_id IS DISTINCT FROM uid OR old.program_id IS DISTINCT FROM pid THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  old_entry:=old.entry_id;
  -- An edit that does not answer the opportunity again still belongs to it.
  IF card IS NULL AND old.card_id IS NOT NULL THEN src:=old.source; title:=old.title; kept_card:=old.card_id; END IF;
 ELSIF nullif(_save->>'editEntryId','') IS NOT NULL THEN old_entry:=(_save->>'editEntryId')::uuid;
 END IF;
 IF src='linked' AND kept_card IS NULL THEN src:='work'; card:=NULL; END IF;
 entry_day:=nullif(_save->>'entryDate','')::date;
 IF entry_day IS NULL OR NOT isfinite(entry_day) OR entry_day>private.business_today() THEN RAISE EXCEPTION 'Choose a work date no later than today.'; END IF;
 IF src='plan' AND card IS NOT NULL THEN PERFORM private.ao_validate_repeat_source(card,old.id,vals); END IF;
 issue:=card IS NOT NULL AND (rid IS NULL AND src IN ('plan','review'));
 IF rid IS NOT NULL THEN SELECT * INTO r FROM public.owner_reviews WHERE id=rid; END IF;
 phase:=CASE WHEN r.phase IN ('onboarding','ongoing') THEN r.phase ELSE coalesce(_save->>'phase','ongoing') END;
 -- A receipt is the replay key and card link, never a second hour total.
 INSERT INTO public.owner_work_saves(id,program_id,actor_id,source,card_id,title,field_values,files,property_ids,supersedes,flagged,work_date)
 VALUES(sid,pid,uid,src,coalesce(card,kept_card),coalesce(title,'Added work'),vals,files,homes,old.id,issue,entry_day);
 IF mins>0 OR old_entry IS NOT NULL THEN
  IF old_entry IS NOT NULL THEN
   IF EXISTS(SELECT 1 FROM public.owner_time_entries e WHERE e.id=old_entry AND e.owner_user_id=uid AND e.activity=act AND e.minutes=mins AND e.entry_date=(_save->>'entryDate')::date) AND jsonb_array_length(paths)=0 THEN eid:=old_entry;
   ELSE eid:=public.owner_update_time_entry(old_entry,jsonb_build_object('mode','edit','activity',act,'entryDate',_save->>'entryDate','minutes',mins,'addPaths',paths,'allowZero',mins=0)); END IF;
  ELSE
   -- Invalid legacy scope is flagged, not guessed; preserve the exact card link in the receipt.
   IF rid IS NOT NULL AND (r.task_type NOT IN ('property_specific','multi_property','program_wide') OR r.task_type IS NULL OR r.status NOT IN ('awaiting_owner','answered','returned')) THEN issue:=true; rid:=NULL; END IF;
   eid:=public.log_owner_time_entry(jsonb_build_object('programId',pid,'phase',phase,'entryDate',_save->>'entryDate','minutes',mins,
    'activity',CASE WHEN length(trim(act))>=3 THEN act ELSE coalesce(title,'Added work') END,
    'confirmed',true,'reviewId',rid,'ticketId',CASE WHEN rid IS NOT NULL THEN r.ticket_id ELSE NULL END,
    'attachmentPaths',paths,'attachmentPath',paths->>0,'cardSaveKey',sid),homes);
   IF length(trim(act))<3 THEN issue:=true; END IF;
  END IF;
  UPDATE public.owner_work_saves SET entry_id=eid,flagged=issue WHERE id=sid;
  IF issue THEN UPDATE public.owner_time_entries SET flagged=true WHERE id=eid; END IF;
 END IF;
 IF card IS NOT NULL AND coalesce(_save->>'mode','save')<>'add' THEN
  IF src='plan' THEN
   IF pc.owner_completed_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.ao_contributions c WHERE c.plan_card_id=card) THEN tmp:=public.ao_submit_card(card,vals,files);
   ELSE
    IF NOT EXISTS(SELECT 1 FROM public.ao_contributions c WHERE c.plan_card_id=card AND c.field_values=vals AND c.files=files) THEN
     tmp:=public.ao_edit_card_answer(card,vals,files);
    END IF;
   END IF;
  ELSIF src='review' THEN
   IF nullif(_save->>'approvalId','') IS NOT NULL AND nullif(_save->>'decision','') IS NOT NULL AND nullif(_save->>'publicationId','') IS NOT NULL THEN
    SELECT * INTO ap FROM public.approvals WHERE id=(_save->>'approvalId')::uuid;
    IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,ap.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
    IF ap.status='pending' THEN PERFORM public.respond_owner_approval(ap.id,(_save->>'publicationId')::uuid,ap.updated_at,(_save->>'decision') IN ('yes','approved','authorize'),act); END IF;
   END IF;
   IF r.status IN ('awaiting_owner','returned') THEN
    tmp:=public.respond_owner_review(card,r.updated_at,CASE WHEN r.auto_ticket THEN 'acknowledged' ELSE coalesce(nullif(_save->>'decision',''),'acknowledged') END,act,r.owner_update_revision);
   ELSIF nullif(act,'') IS NOT NULL THEN tmp:=public.owner_item_add(card,act); END IF;
  ELSIF src='opportunity' THEN
   IF nullif(_save->>'decision','') IS NOT NULL THEN
    PERFORM public.respond_owner_opportunity(card,'decision',_save->>'decision',act);
   ELSIF 'feedback'=ANY(w.response_types) THEN
    PERFORM public.respond_owner_opportunity(card,'feedback',NULL,act);
   ELSE PERFORM public.complete_owner_opportunity(card); END IF;
  ELSIF src IN ('approval','action') AND ap.status='pending' AND nullif(_save->>'decision','') IS NOT NULL AND nullif(_save->>'publicationId','') IS NOT NULL THEN
   PERFORM public.respond_owner_approval(card,(_save->>'publicationId')::uuid,ap.updated_at,(_save->>'decision') IN ('yes','approved','authorize'),act);
  ELSE issue:=true; UPDATE public.owner_work_saves SET flagged=true WHERE id=sid;
  END IF;
 END IF;
 IF coalesce((_save->>'closeSeries')::boolean,false) THEN
  IF src<>'plan' OR card IS NULL THEN RAISE EXCEPTION 'Only a repeat series can be closed here.'; END IF;
  PERFORM public.ao_close_meeting_series(card);
 END IF;
 RETURN sid;
END $function$
;

CREATE OR REPLACE FUNCTION public.read_owner_work_history(_program uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result jsonb; owner_access boolean:=private.owner_program_readable(auth.uid(),_program,false);
BEGIN
 IF NOT (coalesce(owner_access,false) OR private.is_staff(auth.uid())) OR (private.is_synthetic_account() AND NOT EXISTS(SELECT 1 FROM public.owner_programs WHERE id=_program AND is_demo)) THEN
  RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
 END IF;
 WITH hours AS (
  SELECT e.*,EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL) AS superseded
  FROM public.owner_time_entries e JOIN public.owner_programs p ON p.id=e.program_id
  WHERE e.program_id=_program AND e.is_demo=p.is_demo AND e.archived_at IS NULL
 ), rows AS (
 SELECT jsonb_build_object('id',e.id,'entryId',e.id,'reviewId',e.review_id,'saveId',s.id,'source',coalesce(s.source,'work'),'cardId',CASE WHEN s.source='linked' THEN NULL ELSE s.card_id END,
 'title',CASE WHEN s.card_id IS NOT NULL THEN s.title ELSE coalesce(rv.title,s.title,e.activity) END,'kind',CASE WHEN s.card_id IS NOT NULL OR rv.id IS NOT NULL THEN 'Card' ELSE 'Added work' END,
 'asked',private.owner_work_asked(s.card_id,e.review_id),'note',nullif(concat_ws(E'\n\n',nullif(btrim(e.output),''),nullif(btrim(e.comments),'')),''),'evidence',private.owner_entry_files(e.id),
 'date',e.entry_date,'savedAt',e.created_at,'activity',concat_ws(E'\n',e.activity,nullif(s.field_values->>'link','')),'minutes',e.minutes,'superseded',e.superseded,
 'actorId',e.owner_user_id,'values',coalesce(s.field_values,'{}'::jsonb),'files',coalesce(s.files,'[]'::jsonb),
 'paths',coalesce(e.attachment_paths,'[]'::jsonb),'propertyIds',coalesce((SELECT jsonb_agg(property_id) FROM public.owner_time_entry_properties WHERE entry_id=e.id),'[]'::jsonb),
 'flagged',e.flagged) AS row FROM hours e LEFT JOIN LATERAL(SELECT * FROM public.owner_work_saves z WHERE z.entry_id=e.id ORDER BY saved_at DESC LIMIT 1) s ON true
 LEFT JOIN public.owner_reviews rv ON rv.id=e.review_id AND rv.program_id=e.program_id
 UNION ALL
 SELECT jsonb_build_object('id',s.id,'entryId',NULL,'saveId',s.id,'source',s.source,'cardId',s.card_id,'title',s.title,'asked',private.owner_work_asked(s.card_id,NULL),'kind',CASE WHEN s.card_id IS NULL THEN 'Added work' ELSE 'Card' END,
 'date',coalesce(s.work_date::text,''),'savedAt',s.saved_at,'activity',concat_ws(E'\n',s.field_values->>'activity',nullif(s.field_values->>'link','')),'minutes',0,
 'superseded',EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.supersedes=s.id),'actorId',s.actor_id,'values',s.field_values,'files',s.files,'paths','[]'::jsonb,'propertyIds',to_jsonb(s.property_ids),'flagged',s.flagged)
 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.entry_id IS NULL
 UNION ALL
 SELECT jsonb_build_object('id',c.id,'entryId',NULL,'saveId',NULL,'source','plan','cardId',c.plan_card_id,'asked',private.owner_work_asked(c.plan_card_id,NULL),'title',coalesce(c.title_snapshot,l.title),'kind','Card',
 'date','','savedAt',c.submitted_at,'activity',coalesce(c.field_values->>'activity',c.field_values::text),'minutes',0,
 'superseded',false,'reviewId',(SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc WHERE pc.id=c.plan_card_id),'actorId',c.submitted_by,'values',c.field_values,'files',c.files,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(c.property_id),'flagged',false)
 FROM public.ao_contributions c JOIN public.ao_library_cards l ON l.id=c.card_id
 WHERE c.program_id=_program AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.source='plan' AND s.card_id=c.plan_card_id)
 UNION ALL
 SELECT jsonb_build_object('id',r.id,'entryId',NULL,'saveId',NULL,'source','review','cardId',r.id,'asked',private.owner_work_asked(r.id,NULL),'title',r.title,'kind','Card','date','',
 'savedAt',r.responded_at,'activity',r.owner_response,'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,
 'propertyIds',CASE WHEN r.property_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(r.property_id) END,'flagged',false)
 FROM public.owner_reviews r WHERE r.program_id=_program AND r.responded_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.owner_review_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=r.id AND s.source<>'linked')
 UNION ALL
 SELECT jsonb_build_object('id',w.id,'entryId',NULL,'saveId',NULL,'source','opportunity','cardId',w.id,'asked',private.owner_work_asked(w.id,NULL),'title',w.title,'kind','Card',
 'date','','savedAt',coalesce(w.completed_at,w.responded_at),'activity',coalesce(w.owner_response->-1->>'text',''),
 'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(w.property_id),'flagged',false)
 FROM public.work_items w WHERE w.program_id=_program AND w.kind='opportunity' AND (w.completed_at IS NOT NULL OR w.responded_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=w.id AND s.source<>'linked')
 ) SELECT coalesce(jsonb_agg(row ORDER BY row->>'savedAt' DESC,row->>'id'),'[]'::jsonb) INTO result FROM rows;
 RETURN result;
END $function$
;
