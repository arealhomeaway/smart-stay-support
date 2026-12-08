-- Active Owner year-round work and six-home prerequisites. Staged; no live application.
CREATE TABLE private.active_owner_year_round_backup(key text PRIMARY KEY,payload jsonb NOT NULL);
INSERT INTO private.active_owner_year_round_backup VALUES ('meta',jsonb_build_object('started_at',now()));
INSERT INTO private.active_owner_year_round_backup SELECT 'card:'||id::text,to_jsonb(c) FROM public.ao_library_cards c WHERE code IN ('N10','A14');
INSERT INTO private.active_owner_year_round_backup SELECT 'plan:'||id::text,to_jsonb(pc) FROM public.ao_home_plan_cards pc WHERE EXISTS(SELECT 1 FROM public.ao_library_cards c WHERE c.id=pc.card_id AND c.code IN ('N10','A14'));
INSERT INTO private.active_owner_year_round_backup SELECT 'review:'||r.id::text,to_jsonb(r) FROM public.owner_reviews r WHERE EXISTS(
  SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE pc.owner_review_id=r.id AND c.code IN ('N10','A14'));
ALTER TABLE public.owner_work_saves ADD COLUMN work_date date;
ALTER TABLE public.ao_contributions ADD COLUMN title_snapshot text;
UPDATE public.ao_contributions c SET title_snapshot=l.title FROM public.ao_library_cards l WHERE l.id=c.card_id AND c.title_snapshot IS NULL;

ALTER TABLE public.ao_library_cards DROP CONSTRAINT ao_library_cards_repeat_rule_check;
ALTER TABLE public.ao_library_cards ADD CONSTRAINT ao_library_cards_repeat_rule_check CHECK (
  repeat_rule IN ('once','weekly_manual_close','monthly_manual_close','stay_manual_close')
  AND (repeat_rule<>'weekly_manual_close' OR meeting_type='weekly')
  AND (repeat_rule NOT IN ('monthly_manual_close','stay_manual_close') OR meeting_type IS NULL)
);

CREATE TABLE public.ao_appliance_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_card_id uuid NOT NULL UNIQUE REFERENCES public.ao_home_plan_cards(id),
  property_id uuid NOT NULL REFERENCES public.properties(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  notes text,
  files jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_by uuid,
  completed_at timestamptz
);
GRANT SELECT ON public.ao_appliance_verifications TO authenticated;
GRANT ALL ON public.ao_appliance_verifications TO service_role;
ALTER TABLE public.ao_appliance_verifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY ao_appliance_verifications_staff_read ON public.ao_appliance_verifications
  FOR SELECT TO authenticated USING (private.is_staff(auth.uid()));

-- Three real template steps. They stay open until the Project Manager does the work.
INSERT INTO public.onboarding_tasks(
  id,property_id,stage,title,detail,description,done_when,video_url,assigned_to,assigned_seat,
  status,blocks_handoff,is_required,requires_owner_approval,evidence_required,sort_order,
  schedule_anchor,schedule_offset_days,schedule_offset_unit,due_on_source,tags,template_task_id,
  is_demo,owner_dependency,created_by
)
SELECT x.id,p.id,tt.stage,tt.title,tt.detail,tt.description,tt.done_when,tt.video_url,op.project_manager,
  coalesce(tt.functional_role,tt.role),'open',false,tt.is_required,false,false,tt.sort_order,
  tt.schedule_anchor,tt.offset_days,coalesce(tt.offset_unit,'calendar'),'template_v2',tt.tags,tt.id,
  false,null,NULL
FROM (VALUES
  ('a1000000-0000-4000-8000-000000000001'::uuid,'61d75516-d1ea-43b4-a8f9-f2476393c516'::uuid),
  ('a1000000-0000-4000-8000-000000000002'::uuid,'2ac3120b-cec9-4735-b4b6-c130bdab63fd'::uuid),
  ('a1000000-0000-4000-8000-000000000003'::uuid,'cef6cc5e-9c71-4110-9261-6165c75d1adc'::uuid)
) x(id,property_id)
JOIN public.properties p ON p.id=x.property_id AND p.is_demo=false AND p.archived_at IS NULL
JOIN public.onboarding_projects op ON op.property_id=p.id AND op.status='active'
JOIN public.onboarding_template_tasks tt ON tt.id='cc81839b-69c4-4953-a46b-10bad4b44147';

UPDATE public.ao_home_plan_cards pc SET linked_task_id=x.task_id
FROM (VALUES
  ('98ddfca4-3aca-4468-bd6f-9c745f620f64'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid),
  ('5d1edf36-cb82-43ac-9077-b28f4ba4e9e9'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid),
  ('a966bcbf-7d32-48c8-9b0c-128fed5d5885'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid),
  ('e9e3690d-5034-4ba7-85f8-86c21e74e1cd'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid),
  ('ac1a74d2-654d-4f95-af3b-7262a572e711'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid),
  ('c421e297-69a6-478b-bbfa-ea1705447a3d'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid)
) x(plan_card_id,task_id)
WHERE pc.id=x.plan_card_id AND pc.join_outcome='locked' AND pc.unlocked_at IS NULL AND pc.linked_task_id IS NULL;

-- Reuse the two existing families; snapshots keep historical titles unchanged.
UPDATE public.ao_library_cards SET
  title='Review monthly guest feedback and choose useful improvements',
  what_text='Choose a month with real guest feedback. Read the reviews and comments, identify patterns and suggest one useful improvement, or record why no change is needed.',
  why_text='Regular review helps you and ARHA respond to what guests actually experience without repeating an unchanged exercise.',
  how_text=E'1. Choose the month you are reviewing.\n2. Read the guest feedback available for your home.\n3. Note a pattern, a specific improvement, or why nothing needs changing.\n4. Save the month, your notes and the actual time you spent. Each month stays in My History.',
  required_output='Monthly feedback review with a pattern, improvement or reason no change is needed',
  documentation_note='Keep the review month, your notes and actual time with each entry. Use a new entry for a new month; edit an existing entry to correct it.',
  opens_text='Guest feedback is available for your home',lock_rule='none',linked_template_task_ids='{}',
  repeat_rule='monthly_manual_close',version=version+1,updated_at=now()
WHERE code='N10';
INSERT INTO public.ao_library_card_history(card_id,version,snapshot,changed_by)
SELECT id,version,to_jsonb(c),NULL FROM public.ao_library_cards c WHERE code='N10';

UPDATE public.ao_library_cards SET
  title='Review your home after a stay',
  what_text='Choose a real stay and review its cleaning and maintenance record. If a walkthrough was arranged, document what you personally checked. Flag a specific condition or improvement, or record that nothing needs changing.',
  why_text='A stay-by-stay record helps you see how the home is holding up and gives ARHA useful follow-up without confusing cleaner completion with staff review.',
  how_text=E'1. Choose the stay you are reviewing.\n2. Review the confirmed cleaning record, shared photos and linked maintenance. A missing record is not a clean bill of health.\n3. Add your observations or a genuine walkthrough record.\n4. Save the stay, your notes and actual time. Each stay stays in My History.',
  required_output='Stay-specific review with observations and any follow-up for ARHA',
  documentation_note='Keep the stay, notes, shared files and actual time with each entry. Cleaner completion and ARHA review remain separate facts.',
  opens_text='A real stay at your home has ended',lock_rule='none',linked_template_task_ids='{}',
  repeat_rule='stay_manual_close',version=version+1,updated_at=now()
WHERE code='A14';
INSERT INTO public.ao_library_card_history(card_id,version,snapshot,changed_by)
SELECT id,version,to_jsonb(c),NULL FROM public.ao_library_cards c WHERE code='A14';

INSERT INTO public.ao_library_cards(
  id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule
) VALUES (
  'a6600000-0000-4000-8000-000000000066',1,'Review monthly pricing and positioning',
  'Choose a month and compare your home''s current positioning with relevant comparable homes. Explain a pricing recommendation or question for ARHA. Use real available information and your own research.',
  'A monthly review keeps pricing discussions current and separate from the one-time Pricing meeting and four-week comparable-listings exercise.',
  E'1. Choose the review month.\n2. Review available pricing information and relevant comparable homes.\n3. Write a specific recommendation, question, or why the current approach still makes sense.\n4. Save the month, your notes and actual time. Each month stays in My History.',
  'Monthly pricing recommendation or questions with supporting context',
  'Keep the review month, comparison notes, links and actual time with each entry. No rates or occupancy are invented.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A66','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[
    {"key":"recommendation","label":"Recommendation or current approach","type":"long_text"},
    {"key":"reason","label":"Comparison and reasoning","type":"long_text"},
    {"key":"question","label":"Question for ARHA","type":"long_text"}
  ]',false,false,NULL,'monthly_manual_close'
);
