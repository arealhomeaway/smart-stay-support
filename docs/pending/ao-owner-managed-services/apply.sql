-- ao-owner-managed-services: six new Active Owner cards, open on day one, no owner notices.
DO $pre$ BEGIN
  IF EXISTS(SELECT 1 FROM public.ao_library_cards WHERE code IN ('A67','A68','A69','A70','A71','A72')) THEN RAISE EXCEPTION 'Cards already exist'; END IF;
END $pre$;
ALTER TABLE public.ao_library_cards DROP CONSTRAINT ao_library_cards_repeat_rule_check;
ALTER TABLE public.ao_library_cards ADD CONSTRAINT ao_library_cards_repeat_rule_check CHECK (
  repeat_rule IN ('once','weekly_manual_close','monthly_manual_close','stay_manual_close','service_manual_close')
  AND (repeat_rule<>'weekly_manual_close' OR meeting_type='weekly')
  AND (repeat_rule NOT IN ('monthly_manual_close','stay_manual_close','service_manual_close') OR meeting_type IS NULL));
-- Repeat-aware functions accept the new rule (literal list swap; aborts if the list is missing).
DO $fn$ DECLARE f text; d text; BEGIN
  FOREACH f IN ARRAY ARRAY['public.ao_submit_card(uuid,jsonb)','public.ao_edit_card_answer(uuid,jsonb,jsonb)','public.ao_close_meeting_series(uuid)'] LOOP
    d:=pg_get_functiondef(f::regprocedure);
    IF position($$'stay_manual_close')$$ IN d)=0 THEN RAISE EXCEPTION 'Repeat list not found in %', f; END IF;
    EXECUTE replace(d,$$'stay_manual_close')$$,$$'stay_manual_close','service_manual_close')$$);
  END LOOP; END $fn$;
INSERT INTO public.ao_library_cards(id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule) VALUES (
  'a6700000-0000-4000-8000-000000000067',1,'Build a backup vendor list with local deals','Find two dependable local providers for each of HVAC, electrical, plumbing and handyman work, and note any deals they offer.','A ready backup list means a repair never waits when our usual vendor is booked.',E'1. For each trade (HVAC, Electrician, Plumber, Handyman), find two providers that serve your area.
2. Confirm license and insurance, and whether they take after-hours calls.
3. Ask each one about new-customer or service-plan deals and when the deal ends.
4. Save the list. ARHA reviews any provider before sending them work.','Saved answers and files','Keep real records only.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A67','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[{"key":"vendors","label":"Providers: name, trade, phone, email, website, licensed and insured, after hours, deal, deal ends","type":"long_text"},{"key":"files","label":"Quotes or flyers","type":"files"}]',false,false,NULL,'once');
INSERT INTO public.ao_library_cards(id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule) VALUES (
  'a6800000-0000-4000-8000-000000000068',1,'Set up quarterly pest control in your name','Choose a pest control provider, open the account in your name and keep quarterly service running.','Regular treatment keeps guests comfortable and protects the home between stays.',E'1. Compare two providers.
2. Open the account in your name and schedule the first visit.
3. Share the provider, schedule and door access needs with ARHA so visits fit around guests.
4. Log each visit with its date, notes and report or invoice.','Saved answers and files','Keep real records only.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A68','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[{"key":"provider","label":"Provider and contact","type":"short_text"},{"key":"account","label":"Account holder","type":"short_text"},{"key":"schedule","label":"Start date and visit schedule","type":"short_text"},{"key":"cost","label":"Cost per visit and contract terms","type":"long_text"},{"key":"access","label":"Door access needed","type":"short_text"},{"key":"files","label":"Report or invoice","type":"files"}]',false,false,NULL,'service_manual_close');
INSERT INTO public.ao_library_cards(id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule) VALUES (
  'a6900000-0000-4000-8000-000000000069',1,'Set up quarterly lawn fertilization and weed control in your name','Choose a lawn treatment provider, open the account in your name and keep quarterly fertilization and weed control running.','A healthy yard is the first thing guests see.',E'1. Compare two providers.
2. Open the account in your name and schedule the first treatment.
3. Share the provider and schedule with ARHA so visits fit around guests.
4. Log each visit with its date, notes and report or invoice.','Saved answers and files','Keep real records only.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A69','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[{"key":"provider","label":"Provider and contact","type":"short_text"},{"key":"account","label":"Account holder","type":"short_text"},{"key":"schedule","label":"Start date and visit schedule","type":"short_text"},{"key":"cost","label":"Cost per visit and contract terms","type":"long_text"},{"key":"access","label":"Door access needed","type":"short_text"},{"key":"files","label":"Report or invoice","type":"files"}]',false,false,NULL,'service_manual_close');
INSERT INTO public.ao_library_cards(id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule) VALUES (
  'a7000000-0000-4000-8000-000000000070',1,'Set up quarterly HVAC maintenance in your name','Choose an HVAC provider, open a maintenance plan in your name and keep quarterly service running.','Regular service prevents breakdowns during stays and extends the system''s life.',E'1. Compare two providers or plans.
2. Open the plan in your name and schedule the first visit.
3. Share the provider, schedule and access needs with ARHA so visits fit around guests.
4. Log each visit with its date, notes and report or invoice.','Saved answers and files','Keep real records only.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A70','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[{"key":"provider","label":"Provider and contact","type":"short_text"},{"key":"account","label":"Account holder","type":"short_text"},{"key":"schedule","label":"Start date and visit schedule","type":"short_text"},{"key":"cost","label":"Cost per visit and contract terms","type":"long_text"},{"key":"access","label":"Door access needed","type":"short_text"},{"key":"files","label":"Report or invoice","type":"files"}]',false,false,NULL,'service_manual_close');
INSERT INTO public.ao_library_cards(id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule) VALUES (
  'a7100000-0000-4000-8000-000000000071',1,'Design your spring garden','Research plants that thrive in your region, choose a flower garden style and create a mock up for a landscaping team to plant in spring.','A planned garden adds curb appeal guests remember.',E'1. Research plants suited to your region, sun and season.
2. Choose a garden style.
3. Pick your plants and quantities.
4. Create a mock up of the layout by sketch, photo markup or a design app.
5. Save it. ARHA plans the planting with a landscaping team in spring.','Saved answers and files','Keep real records only.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A71','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[{"key":"style","label":"Garden style","type":"short_text"},{"key":"plants","label":"Plants: name, quantity, sun, bloom season","type":"long_text"},{"key":"budget","label":"Budget","type":"short_text"},{"key":"files","label":"Mock up and area photos","type":"files"}]',false,false,NULL,'once');
INSERT INTO public.ao_library_cards(id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule) VALUES (
  'a7200000-0000-4000-8000-000000000072',1,'Choose a welcome gift for guests','Choose a welcome gift that fits your home and area, and plan how it gets restocked.','A thoughtful welcome makes a stay memorable and earns better reviews.',E'1. Choose a gift that fits your home and local area.
2. Check the cost per stay and where it is bought.
3. Avoid alcohol and common allergens.
4. Decide who restocks it and save your choice with a photo.','Saved answers and files','Keep real records only.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A72','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[{"key":"gift","label":"Gift and items","type":"long_text"},{"key":"source","label":"Where to buy","type":"short_text"},{"key":"cost","label":"Cost per stay","type":"short_text"},{"key":"restock","label":"Who restocks","type":"short_text"},{"key":"files","label":"Photo","type":"files"}]',false,false,NULL,'once');
INSERT INTO public.ao_library_card_history(card_id,version,snapshot,changed_by)
SELECT id,version,to_jsonb(c),NULL FROM public.ao_library_cards c WHERE code IN ('A67','A68','A69','A70','A71','A72');
DO $add$ DECLARE p record; c record; prev text:=current_setting('resolve.owner_release_batch',true); BEGIN
  PERFORM set_config('resolve.owner_release_batch','on',true);
  FOR p IN SELECT DISTINCT pc.property_id, pc.program_id FROM public.ao_home_plan_cards pc
    JOIN public.owner_programs op ON op.id=pc.program_id WHERE op.archived_at IS NULL LOOP
    FOR c IN SELECT id FROM public.ao_library_cards WHERE code IN ('A67','A68','A69','A70','A71','A72') LOOP
      IF NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards x WHERE x.program_id=p.program_id AND x.property_id=p.property_id AND x.card_id=c.id) THEN
        PERFORM private.ao_add_plan_card(p.property_id,p.program_id,c.id,'open',NULL,'{}'::jsonb,NULL);
      END IF;
    END LOOP;
  END LOOP;
  PERFORM set_config('resolve.owner_release_batch',coalesce(prev,''),true);
END $add$;
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
VALUES(NULL,'Admin-approved database change','ao_owner_managed_services_applied','ao_library_cards',NULL,'Owner-managed service cards',jsonb_build_object('cards',6));
