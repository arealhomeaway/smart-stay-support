-- homeowner-history-fix, part 2: repair 23 current entries. Apply only after "Approved: apply homeowner-history-fix",
-- after rules.sql. Adds one connection record per entry; every older record stays. Hours, dates and wording are not
-- changed (the hours rows are never touched). No answer, notice, email or chat message is created.
-- 7 entries get back what an earlier version saved; 16 of Rachel Ramsey's November entries are connected to the
-- opportunity they answered (source 'linked': shown with the entry, never sent as a new answer).
DO $repair$
DECLARE n int; bad text; before_sum bigint; before_counts text; after_counts text;
 counts text:='SELECT concat_ws(''/'',(SELECT count(*) FROM public.owner_notifications),(SELECT count(*) FROM public.owner_program_events),(SELECT count(*) FROM public.home_chat_messages),(SELECT count(*) FROM public.email_log),(SELECT count(*) FROM public.ao_contributions),(SELECT count(*) FROM public.ao_contribution_changes),(SELECT count(*) FROM public.owner_time_entries))';
BEGIN
 IF to_regprocedure('private.owner_entry_saved_work(uuid)') IS NULL THEN RAISE EXCEPTION 'STOP: apply rules.sql first.'; END IF;
 IF EXISTS(SELECT 1 FROM public.audit_log WHERE action='owner_work_save.restored' AND after_value->>'package'='homeowner-history-fix'
   AND EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.id=(after_value->>'saveId')::uuid)) THEN RAISE EXCEPTION 'STOP: this repair was already applied.'; END IF;
 CREATE TEMP TABLE _fix(entry_id uuid PRIMARY KEY,own_save text,restore_save uuid,link_card uuid,title text,basis text) ON COMMIT DROP;
 INSERT INTO _fix VALUES
  ('82d95ac2-90e3-49db-8f05-2ef832b56521'::uuid,'c2d57299','3023ddb9-002e-4f75-b062-403304bd5f16'::uuid,NULL::uuid,'Plan your home''s photo order and captions','saved with an earlier version of this entry'),
  ('8db060f3-cadd-4957-899a-052b4c9d3c9a'::uuid,'d7ec2805','eca7dc92-3e15-4387-8d74-881f81451a81'::uuid,NULL::uuid,'Build your home''s appliance, systems and warranty records','saved with an earlier version of this entry'),
  ('d03ed24f-4f8e-48c0-8b76-0792b79be046'::uuid,NULL,'1953edb4-608c-4cf1-b8b4-59ba7581dc88'::uuid,NULL::uuid,'Research a planned home improvement with three quotes','saved with an earlier version of this entry'),
  ('527886ef-6e9a-4534-a3b6-dfdc6068aa0c'::uuid,NULL,'2d3016a2-f040-43dd-9c55-b4b3933e98bd'::uuid,NULL::uuid,'Draft a Facebook launch campaign','saved with an earlier version of this entry'),
  ('468365ee-4b88-4cbd-a7b7-94703b221b7f'::uuid,NULL,'96c7b11b-945c-4870-b72e-d177697165ff'::uuid,NULL::uuid,'Build a backup vendor list with local deals','saved with an earlier version of this entry'),
  ('33be8574-27fb-4dc5-998b-5780e1857592'::uuid,NULL,'d0e4cf3b-b43c-4cf7-ad62-76f2d372f680'::uuid,NULL::uuid,'Choose a welcome gift for guests','saved with an earlier version of this entry'),
  ('dd9ee1f6-6b56-4227-a0fe-53f0cba707e1'::uuid,NULL,'75176934-fd72-4e5b-9191-ed46af149e51'::uuid,NULL::uuid,'Added work','saved with an earlier version of this entry'),
  ('75dad69d-797f-41a6-ace0-721efb8af35a'::uuid,NULL,NULL,'293ef6f2-f184-466c-8f6d-d8b2913b2340'::uuid,'Share your home design preferences','her words name it'),
  ('77e37f1a-7710-489f-8fc6-51b2ab3ef6a8'::uuid,NULL,NULL,'293ef6f2-f184-466c-8f6d-d8b2913b2340'::uuid,'Share your home design preferences','her words name it'),
  ('74bd9eb9-7eb3-469e-8e0a-20f282b310c2'::uuid,NULL,NULL,'893e9661-fd47-4e38-8204-3f3cdc592c99'::uuid,'Provide closing and home records','likely; answered 2 minutes earlier; Emily approved the match Dec 31'),
  ('9897780a-c202-41d2-8f67-6dbdaf87d935'::uuid,'99ce99b9',NULL,'337d79bb-586e-460b-aa28-85c8d76b8dc4'::uuid,'Set up utility accounts for your home','her words name it'),
  ('6a096d4e-d293-4f72-9bc6-939d41c1f2d4'::uuid,NULL,NULL,'2701b8d5-18a3-43a3-bcff-fccd2358d1c6'::uuid,'Authorize the make-ready estimate','her words name it'),
  ('7817ddc6-6ea2-44d5-8490-6c91f59b1262'::uuid,NULL,NULL,'890d8e9d-11bd-45ec-a2f6-eb3f66903c35'::uuid,'Share the mood boards and floor plans with the owner','likely; approved 10 seconds later; Emily approved the match Dec 31'),
  ('5997a0ab-163a-4988-ad2c-a5dcdcb9e84f'::uuid,NULL,NULL,'546c3fd4-873a-4458-b257-27057bbd6acb'::uuid,'Build a maintenance calendar for your home','her words name it'),
  ('b393fa03-3002-4a36-8f2b-19dedc8b1725'::uuid,NULL,NULL,'38f9b38d-ce14-4ae5-abed-66983d1fe028'::uuid,'Compare neighborhood, school and commute information for guests','likely; same description; Emily approved the match Dec 31'),
  ('f46e3ad7-f3c8-481b-98de-ee0be71c3aee'::uuid,NULL,NULL,'4b0385b6-abba-4af9-9759-04d4a48a73ad'::uuid,'Create house notes for future guests','her words name it'),
  ('51ee4d28-59d1-4b33-b0ea-732c678e4b67'::uuid,NULL,NULL,'a5fca522-7885-4689-bc8f-2f8e3ab7bad5'::uuid,'Review and respond to the mood board','answered 5 seconds after saving'),
  ('4fa84fdb-15f4-4de7-9a11-127cc8d6b90b'::uuid,'b2a92aa0',NULL,'d990853e-c328-4ef3-ba3a-f971034a8bbd'::uuid,'Build a referral contact list based on your personal connections','same document as the Nov 28 answer'),
  ('316cc2cf-58e1-4ea0-a9a1-5623459038e0'::uuid,'7f10c234',NULL,'dd33bbb7-da99-4ced-a547-db5b2323140a'::uuid,'Draft a Facebook launch campaign','same document as the Nov 28 answer'),
  ('fce7f92b-0cbb-4a35-9c1f-17424bda7a4a'::uuid,'042b53b3',NULL,'abec4bcd-cef8-4860-8f42-3b3daac96096'::uuid,'Draft an Instagram launch campaign','same document as the Nov 28 answer'),
  ('e362050d-b36a-47e3-b594-cb1b0b1c203c'::uuid,'1e06c998',NULL,'d280ce21-3bf9-4ec4-b07d-30c81142947d'::uuid,'Draft a property FAQ and talking points','same document as the Nov 28 answer'),
  ('2676000a-66f3-4f26-ba65-b85e05ea4991'::uuid,'5d735f6f',NULL,'38f9b38d-ce14-4ae5-abed-66983d1fe028'::uuid,'Compare neighborhood, school and commute information for guests','same document as the Nov 28 answer'),
  ('cc2f3842-5fa7-4683-a60a-ae55cfeb6c1f'::uuid,'577e9231',NULL,'4b0385b6-abba-4af9-9759-04d4a48a73ad'::uuid,'Create house notes for future guests','likely; same opening words; Emily approved the match Dec 31');
 -- Stop if a homeowner changed, deleted or re-saved any of these entries since Dec 31.
 SELECT string_agg(f.entry_id::text,', ') INTO bad FROM _fix f LEFT JOIN public.owner_time_entries e ON e.id=f.entry_id AND e.archived_at IS NULL AND NOT e.is_demo
  LEFT JOIN LATERAL (SELECT s.id FROM public.owner_work_saves s WHERE s.entry_id=f.entry_id ORDER BY s.saved_at DESC LIMIT 1) own ON true
  WHERE e.id IS NULL OR EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL)
   OR left(own.id::text,8) IS DISTINCT FROM f.own_save OR (f.link_card IS NOT NULL AND e.program_id<>'c4f09fc4-7c10-4f35-964d-ed183d7691d7');
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'STOP: these entries changed since this was prepared: %',bad; END IF;
 -- What is restored must come from an earlier version of the same entry, by the same person.
 SELECT string_agg(f.entry_id::text,', ') INTO bad FROM _fix f JOIN public.owner_time_entries e ON e.id=f.entry_id LEFT JOIN public.owner_work_saves s ON s.id=f.restore_save
  WHERE f.restore_save IS NOT NULL AND (s.id IS NULL OR s.title<>f.title OR s.program_id<>e.program_id OR s.actor_id<>e.owner_user_id OR s.entry_id NOT IN (
   WITH RECURSIVE v AS (SELECT e.id,e.amends_entry_id UNION ALL SELECT o.id,o.amends_entry_id FROM public.owner_time_entries o JOIN v ON o.id=v.amends_entry_id) SELECT id FROM v));
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'STOP: the saved version to restore does not match: %',bad; END IF;
 -- What is connected must be a finished opportunity in this program with exactly this title.
 SELECT string_agg(f.entry_id::text,', ') INTO bad FROM _fix f WHERE f.link_card IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards l ON l.id=pc.card_id WHERE pc.id=f.link_card AND pc.program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7' AND pc.owner_completed_at IS NOT NULL AND l.title=f.title)
  AND NOT EXISTS(SELECT 1 FROM public.owner_reviews r WHERE r.id=f.link_card AND r.program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7' AND r.responded_at IS NOT NULL AND r.title=f.title);
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'STOP: the opportunity to connect does not match: %',bad; END IF;
 SELECT sum(e.minutes) INTO before_sum FROM _fix f JOIN public.owner_time_entries e ON e.id=f.entry_id;
 EXECUTE counts INTO before_counts;

 INSERT INTO public.owner_work_saves(id,program_id,actor_id,source,card_id,title,entry_id,field_values,files,property_ids,supersedes,flagged,work_date)
 SELECT md5('homeowner-history-fix:'||f.entry_id)::uuid,e.program_id,e.owner_user_id,
  CASE WHEN f.link_card IS NOT NULL THEN 'linked' ELSE s.source END,coalesce(f.link_card,s.card_id),f.title,e.id,
  coalesce(s.field_values,'{}'::jsonb)||jsonb_build_object('activity',e.activity),coalesce(s.files,'[]'::jsonb),
  coalesce((SELECT array_agg(p.property_id ORDER BY p.property_id) FROM public.owner_time_entry_properties p WHERE p.entry_id=e.id),'{}'),
  coalesce(own.id,f.restore_save),false,e.entry_date
 FROM _fix f JOIN public.owner_time_entries e ON e.id=f.entry_id
  LEFT JOIN LATERAL (SELECT z.id FROM public.owner_work_saves z WHERE z.entry_id=e.id ORDER BY z.saved_at DESC LIMIT 1) own ON true
  LEFT JOIN public.owner_work_saves s ON s.id=coalesce(f.restore_save,own.id);
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>23 THEN RAISE EXCEPTION 'STOP: % records added, expected 23',n; END IF;
 INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
 SELECT '98bd6696-4018-4965-b645-0471c5ae3925','Admin','owner_work_save.restored','owner_time_entry',f.entry_id,left(f.title,200),
  'Opportunity, links and files shown again on this entry ('||f.basis||'). Hours, date and wording unchanged.',
  jsonb_build_object('saveId',s.supersedes),jsonb_build_object('package','homeowner-history-fix','saveId',s.id,'cardId',s.card_id,'source',s.source)
 FROM _fix f JOIN public.owner_work_saves s ON s.id=md5('homeowner-history-fix:'||f.entry_id)::uuid;
 EXECUTE counts INTO after_counts;
 IF after_counts IS DISTINCT FROM before_counts OR before_sum IS DISTINCT FROM (SELECT sum(e.minutes) FROM _fix f JOIN public.owner_time_entries e ON e.id=f.entry_id) THEN
  RAISE EXCEPTION 'STOP: something other than the connections changed (% to %)',before_counts,after_counts; END IF;
END $repair$;
