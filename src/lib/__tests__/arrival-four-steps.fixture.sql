-- Isolated-only fixtures copied from the existing arrival regression suite. No external calls.

CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA cron;
CREATE TABLE cron.jobs(name text PRIMARY KEY, schedule text, command text);
CREATE FUNCTION cron.schedule(_n text, _s text, _c text) RETURNS bigint LANGUAGE sql AS
  $$ INSERT INTO cron.jobs VALUES (_n, _s, _c) ON CONFLICT (name) DO UPDATE SET schedule = EXCLUDED.schedule RETURNING 1::bigint $$;
CREATE FUNCTION cron.unschedule(_n text) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.jobs WHERE name = _n RETURNING true $$;
CREATE TYPE public.app_role AS ENUM ('admin','manager','tech','onboarding');
CREATE TABLE public.me(id uuid);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.me LIMIT 1 $$;
CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
INSERT INTO public.user_roles VALUES ('00000000-0000-4000-8000-0000000000a1','admin'), ('00000000-0000-4000-8000-0000000000c1','tech'), ('00000000-0000-4000-8000-0000000000c2','tech'), ('00000000-0000-4000-8000-0000000000d1','manager');
CREATE FUNCTION private.has_role(_u uuid, _r public.app_role) RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_u AND role=_r) $$;
CREATE FUNCTION public.has_role(_u uuid, _r public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT private.has_role(_u,_r) $$;
CREATE FUNCTION public.is_director(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.is_accounting(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.holds_functional_role(_u uuid, _c text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT _u = '00000000-0000-4000-8000-0000000000d1' $$;
CREATE FUNCTION public.can_view_export_check(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT _u IN ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000d1') $$;
CREATE FUNCTION public.seat_holder_at(_c text, _at timestamptz) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '00000000-0000-4000-8000-0000000000d1'::uuid $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, full_name text, email text);
INSERT INTO public.profiles VALUES ('00000000-0000-4000-8000-0000000000c1', 'Coordinator one', 'c1@example.com');
CREATE TABLE public.feature_flags(key text PRIMARY KEY, label text NOT NULL, enabled boolean NOT NULL DEFAULT false,
  description text, updated_by uuid, updated_at timestamptz DEFAULT now());
CREATE TABLE public.app_settings(key text PRIMARY KEY, value jsonb, updated_by uuid, updated_at timestamptz DEFAULT now());
CREATE TABLE public.integration_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), system text NOT NULL, direction text NOT NULL,
  operation text NOT NULL, external_id text, status text NOT NULL DEFAULT 'pending', error_message text, request_payload jsonb,
  previous_value jsonb, resolved_by uuid, resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.properties(id uuid PRIMARY KEY, name text, nickname text, address_line1 text, is_demo boolean NOT NULL DEFAULT false,
  active boolean DEFAULT true, archived_at timestamptz, breezeway_mapping_state text, breezeway_property_id text, time_zone text,
  check_in_time text, ownerrez_property_id text, access jsonb, created_at timestamptz DEFAULT now());
INSERT INTO public.properties(id, name, address_line1, breezeway_mapping_state, breezeway_property_id, time_zone, check_in_time, ownerrez_property_id, access) VALUES
  ('00000000-0000-4000-8000-000000000101', 'Maple', '1 Maple St', 'verified', '11', 'America/New_York', '16:00', '9001', '{"lock_brand":"Yale","yale_integration_live":"true"}'),
  ('00000000-0000-4000-8000-000000000102', 'Oak', '2 Oak St', 'pending', '12', NULL, NULL, '9002', NULL),
  ('00000000-0000-4000-8000-000000000103', 'New House Setup Elm', '3 Elm St', 'verified', '13', NULL, NULL, '9003', NULL),
  ('00000000-0000-4000-8000-000000000104', 'Fitz', '9211 Fitzgerald Dr.', 'verified', '14', 'America/New_York', '16:00', '9004', NULL),
  ('00000000-0000-4000-8000-000000000105', 'Pine', '5 Pine St', 'verified', '15', NULL, NULL, '9005', NULL);
CREATE FUNCTION public.format_property_label(_p jsonb) RETURNS jsonb LANGUAGE sql STABLE AS
  $$ SELECT jsonb_build_object('primary', _p->>'address_line1') $$;
CREATE FUNCTION private.breezeway_is_new_house(_h text, _t text[], _n text, _nn text) RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT coalesce(_n,'') ILIKE '%new house%' $$;
CREATE TABLE public.work_types(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, category text NOT NULL,
  bucket text NOT NULL DEFAULT 'property_ownership', team text NOT NULL DEFAULT 'property_operations', functional_role_code text,
  default_priority text NOT NULL DEFAULT 'p3', response_minutes int NOT NULL DEFAULT 120, action_start_minutes int NOT NULL DEFAULT 480,
  completion_target text, required_closure_evidence text, active boolean NOT NULL DEFAULT true, sort_order int NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_type text, title text, description text,
  property_id uuid, priority text, suggested_priority text, status text, source_channel text, initiator_type text,
  external_source text, external_id text, reported_at timestamptz, department_code text, functional_role_code text,
  work_type_id uuid, is_demo boolean NOT NULL DEFAULT false, due_at timestamptz, next_action text, next_action_due_at timestamptz,
  guest_in_residence boolean DEFAULT true, reservation_guest_name text, reservation_arrival date, reservation_departure date,
  reservation_guest_count int, reservation_snapshot_at timestamptz, response_due_at timestamptz, action_due_at timestamptz,
  assigned_to uuid, current_action_owner uuid, record_owner uuid, accountable_owner uuid, assignment_source text,
  assignment_note text, acknowledged_at timestamptz, resolved_at timestamptz, resolution_notes text, closure_evidence text,
  outcome_type text, closure_qa_result text DEFAULT 'not_reviewed', action_started_at timestamptz, archived_at timestamptz,
  archived_by uuid, archive_reason text);
CREATE UNIQUE INDEX tickets_external_unique ON public.tickets (external_source, external_id)
  WHERE external_source IS NOT NULL AND external_id IS NOT NULL;
CREATE TABLE public.ticket_activity(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid, author_id uuid, kind text,
  event_type text, body text, internal boolean, is_demo boolean, created_at timestamptz DEFAULT clock_timestamp());
CREATE TABLE public.scorecard_records(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL, recorded_by uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), about_user_id uuid, property_id uuid, stay_ref text, ticket_id uuid,
  note text, details jsonb NOT NULL DEFAULT '{}', refers_to uuid REFERENCES public.scorecard_records(id), is_demo boolean NOT NULL DEFAULT false,
  CONSTRAINT scorecard_records_kind_check CHECK (kind IN ('arrival_readiness','queue_sweep','coaching_cycle','weekly_submission','corrective_commitment','finance_packet')));
CREATE TABLE public.staff_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, kind text, title text, body text,
  entity_id uuid, is_demo boolean);
CREATE FUNCTION public.notify_staff(_u uuid, _k text, _t text, _b text, _et text, _eid uuid, _l text, _p text, _a uuid, _e boolean, _d boolean)
  RETURNS void LANGUAGE sql AS $$ INSERT INTO public.staff_notifications(user_id, kind, title, body, entity_id, is_demo) VALUES (_u,_k,_t,_b,_eid,_d) $$;
CREATE TABLE public.breezeway_work_orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), breezeway_task_id bigint, property_id uuid,
  name text, department text, status text, stage text, report_url text, breezeway_created_at timestamptz);
INSERT INTO public.breezeway_work_orders(breezeway_task_id, property_id, name, department, status, stage) VALUES
  (501, '00000000-0000-4000-8000-000000000101', 'Replace filter', 'maintenance', 'Created', 'new'),
  (502, '00000000-0000-4000-8000-000000000101', 'Old leak', 'maintenance', 'Finished', 'finished');
CREATE TABLE public.owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid, title text);
CREATE TABLE public.owner_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid, title text);

