-- ao-ownerrez-portal-card: one new Active Owner card (A73), open on day one on every current plan, no owner notices.
DO $pre$ BEGIN
  IF EXISTS(SELECT 1 FROM public.ao_library_cards WHERE code='A73') THEN RAISE EXCEPTION 'Card A73 already exists'; END IF;
  IF to_regclass('public.ao_card_progress') IS NOT NULL THEN RAISE EXCEPTION 'ao_card_progress already exists'; END IF;
END $pre$;
-- Checklist progress kept before a card is finished, so an owner can leave and come back.
CREATE TABLE public.ao_card_progress(
  plan_card_id uuid NOT NULL REFERENCES public.ao_home_plan_cards(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  checks jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(plan_card_id, owner_user_id));
ALTER TABLE public.ao_card_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ao_card_progress FROM anon, authenticated;
CREATE FUNCTION public.ao_card_progress_get(_plan_card uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE pc public.ao_home_plan_cards; uid uuid := auth.uid(); r jsonb;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=_plan_card;
  IF NOT FOUND OR uid IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  IF private.owner_current_property_for_actor(uid, pc.property_id, pc.program_id) THEN
    SELECT checks INTO r FROM public.ao_card_progress WHERE plan_card_id=pc.id AND owner_user_id=uid;
  ELSIF private.is_staff(uid) THEN
    -- Staff preview reads the household's latest progress, never writes it.
    SELECT checks INTO r FROM public.ao_card_progress WHERE plan_card_id=pc.id ORDER BY updated_at DESC LIMIT 1;
  ELSE RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  RETURN r;
END $f$;
CREATE FUNCTION public.ao_card_progress_save(_plan_card uuid, _values jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE pc public.ao_home_plan_cards; uid uuid := auth.uid(); clean jsonb;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=_plan_card;
  IF NOT FOUND OR uid IS NULL OR NOT private.owner_current_property_for_actor(uid, pc.property_id, pc.program_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  IF pc.unlocked_at IS NULL OR pc.expired_at IS NOT NULL OR pc.owner_completed_at IS NOT NULL THEN RETURN; END IF;
  -- Keep only true/false ticks for this card's checklist keys.
  SELECT coalesce(jsonb_object_agg(e.key, e.value),'{}'::jsonb) INTO clean
    FROM jsonb_each(coalesce(_values,'{}'::jsonb)) e
    JOIN public.ao_library_cards c ON c.id=pc.card_id
   WHERE jsonb_typeof(e.value)='boolean'
     AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.output_fields) f WHERE f->>'type'='check' AND f->>'key'=e.key);
  INSERT INTO public.ao_card_progress(plan_card_id,owner_user_id,checks) VALUES(pc.id,uid,clean)
  ON CONFLICT(plan_card_id,owner_user_id) DO UPDATE SET checks=EXCLUDED.checks, updated_at=now();
END $f$;
REVOKE ALL ON FUNCTION public.ao_card_progress_get(uuid), public.ao_card_progress_save(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ao_card_progress_get(uuid), public.ao_card_progress_save(uuid,jsonb) TO authenticated;
INSERT INTO public.ao_library_cards(id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule) VALUES (
  'a7300000-0000-4000-8000-000000000073',1,'Learn the OwnerRez Owner Portal','OwnerRez is where you''ll see your property''s calendar, reservations, owner stays, and monthly owner statements. Spend some time getting comfortable with the portal so you always know how your home is performing. Work through the resources below, then check off each item as you go.','','','','',
  NULL,NULL,'flexible','anytime',false,'none','{}','A73','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[{"key": "login", "label": "Log in to your owner portal at https://app.ownerrez.com using the email address ARHA invited you with. If you haven''t set your password yet, use the link in your invitation email, or click \"I forgot my password\" on the login page.", "type": "callout"}, {"key": "h_start", "label": "Start Here", "type": "heading"}, {"key": "r1", "label": "What You''ll See in Your Owner Portal", "type": "link", "url": "https://www.ownerrez.com/support/articles/team-access-portal-experience", "note": "Walkthrough of the calendar, owner stays, statements, and your Owner Dashboard."}, {"key": "r2", "label": "Booking an Owner Stay", "type": "link", "url": "https://www.ownerrez.com/support/articles/owner-bookings", "note": "How to reserve dates for your own stay."}, {"key": "r3", "label": "Understanding Your Owner Statements", "type": "link", "url": "https://www.ownerrez.com/support/articles/property-management-owner-statement-overview", "note": "What your monthly statement shows and how to read it."}, {"key": "h_account", "label": "Your Account", "type": "heading"}, {"key": "r4", "label": "Changing Your Password", "type": "link", "url": "https://www.ownerrez.com/support/articles/changing-my-password"}, {"key": "r5", "label": "Updating Your Profile", "type": "link", "url": "https://www.ownerrez.com/support/articles/my-account-profile"}, {"key": "h_videos", "label": "Videos", "type": "heading"}, {"key": "r6", "label": "Portal Access Overview", "type": "link", "url": "https://www.ownerrez.com/support/articles/portal-access-video"}, {"key": "r7", "label": "Install the OwnerRez App on iPhone", "type": "link", "url": "https://www.ownerrez.com/support/articles/supported-devices-installing-the-ownerrez-app-on-ios-video"}, {"key": "r8", "label": "Install the OwnerRez App on Android", "type": "link", "url": "https://www.ownerrez.com/support/articles/supported-devices-installing-the-ownerrez-app-on-android-video"}, {"key": "c_login", "label": "I logged in to my owner portal", "type": "check"}, {"key": "c_calendar", "label": "I found my property on the calendar", "type": "check"}, {"key": "c_owner_stay", "label": "I know how to book an owner stay", "type": "check"}, {"key": "c_dashboard", "label": "I opened my Owner Dashboard", "type": "check"}, {"key": "c_statements", "label": "I know where to find my monthly owner statements", "type": "check"}, {"key": "c_app", "label": "I installed the OwnerRez app on my phone", "type": "check", "optional": true}, {"key": "footer", "label": "Questions about something you see in your portal? Reach out to your ARHA Operations team.", "type": "link"}]'::jsonb,false,false,NULL,'once');
INSERT INTO public.ao_library_card_history(card_id,version,snapshot,changed_by)
SELECT id,version,to_jsonb(c),NULL FROM public.ao_library_cards c WHERE code='A73';
DO $add$ DECLARE p record; cid uuid:='a7300000-0000-4000-8000-000000000073'; prev text:=current_setting('resolve.owner_release_batch',true); BEGIN
  PERFORM set_config('resolve.owner_release_batch','on',true);
  FOR p IN SELECT DISTINCT pc.property_id, pc.program_id FROM public.ao_home_plan_cards pc
    JOIN public.owner_programs op ON op.id=pc.program_id WHERE op.archived_at IS NULL LOOP
    IF NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards x WHERE x.program_id=p.program_id AND x.property_id=p.property_id AND x.card_id=cid) THEN
      PERFORM private.ao_add_plan_card(p.property_id,p.program_id,cid,'open',NULL,'{}'::jsonb,NULL);
    END IF;
  END LOOP;
  PERFORM set_config('resolve.owner_release_batch',coalesce(prev,''),true);
END $add$;
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
VALUES(NULL,'Admin-approved database change','ao_ownerrez_portal_card_applied','ao_library_cards','a7300000-0000-4000-8000-000000000073','Learn the OwnerRez Owner Portal',jsonb_build_object('cards',1));
