-- Isolated practice only. Real table shapes come from ../active-owner-year-round/practice-schema.sql;
-- the four rules under test are the exact live copies in live-capture/. Everything else is a small stand-in.
CREATE SCHEMA IF NOT EXISTS auth; CREATE SCHEMA IF NOT EXISTS private;
DO $$ BEGIN CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
ALTER TABLE public.owner_work_saves ADD COLUMN work_date date, ADD PRIMARY KEY(id);
ALTER TABLE public.ao_contributions ADD COLUMN title_snapshot text;
CREATE TABLE public.home_chat_messages(id uuid); CREATE TABLE public.email_log(id uuid);
CREATE TABLE public.practice_calls(name text, detail text);
CREATE TABLE public.practice_members(program_id uuid, user_id uuid);
CREATE FUNCTION private.business_today() RETURNS date LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'America/Chicago')::date $$;
CREATE FUNCTION private.is_staff(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='98bd6696-4018-4965-b645-0471c5ae3925' $$;
CREATE FUNCTION private.is_synthetic_account() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION private.owner_program_readable(u uuid,p uuid,b boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.practice_members WHERE program_id=p AND user_id=u) $$;
CREATE FUNCTION private.owner_current_property_for_actor(u uuid,h uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT private.owner_program_readable(u,p,false) $$;
CREATE FUNCTION private.lock_owner_time_program(p uuid,u uuid,a boolean,b boolean) RETURNS public.owner_programs LANGUAGE plpgsql AS $$ DECLARE r public.owner_programs; BEGIN
 IF NOT private.owner_program_readable(u,p,false) THEN RAISE EXCEPTION 'Not allowed'; END IF; SELECT * INTO r FROM public.owner_programs WHERE id=p FOR UPDATE; RETURN r; END $$;
CREATE FUNCTION private.record_homeowner_update(uuid,uuid,text,uuid,text,uuid,text,text) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.practice_calls VALUES('record_homeowner_update',$5) $$;
CREATE FUNCTION private.ao_validate_repeat_source(uuid,uuid,jsonb) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
CREATE FUNCTION public.ao_edit_card_answer(_plan_card uuid,_values jsonb,_files jsonb DEFAULT '[]'::jsonb) RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN
 INSERT INTO public.practice_calls VALUES('ao_edit_card_answer',_plan_card::text); UPDATE public.ao_contributions SET field_values=_values,files=_files WHERE plan_card_id=_plan_card; RETURN gen_random_uuid(); END $$;
CREATE FUNCTION public.ao_submit_card(uuid,jsonb,jsonb) RETURNS uuid LANGUAGE sql AS $$ INSERT INTO public.practice_calls VALUES('ao_submit_card',$1::text) RETURNING gen_random_uuid() $$;
