import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
const db = new PGlite();
const P = "/dev-server/docs/pending/ao-owner-managed-services/";
const pairs = `('2ac3120b-cec9-4735-b4b6-c130bdab63fd','2d05252c-dd0d-4473-adf8-b979fc5b5216','624 Daniel Court',64),('61d75516-d1ea-43b4-a8f9-f2476393c516','2d05252c-dd0d-4473-adf8-b979fc5b5216','1464 Buckland Ct.',64),('79319968-80c9-4f00-b6c9-608c0b1881dc','6cc0d779-9d06-472f-95c1-0a14dfe3b398','9211 Fitzgerald Dr.',61),('8decd427-35f5-43ca-afa2-ee916f98fb95','814b9c32-0910-499b-b4ac-2c7fc026569b','8602 E. Galveston St.',64),('9de75678-9e34-4219-a186-ed0da15f0092','6cc0d779-9d06-472f-95c1-0a14dfe3b398','3915 W 104th St. S.',61),('a0000000-0000-4000-8000-00000000a001','e341b2b0-a6cf-40b3-9d1c-ff7584aec196','DEMO Willow Creek Cottage',60),('bacd3693-5a52-4ec0-a560-1281aadac37e','579cb6ae-c5a5-4aa3-aac2-64eedd2faafe','1399 Foxtail Ln.',61),('cef6cc5e-9c71-4110-9261-6165c75d1adc','9fdad6ba-a752-458f-9ac6-b7a33193607c','3361 E 153rd St S',64),('e0fc2763-1186-4b5a-9866-2bd9ff86f55d','c4f09fc4-7c10-4f35-964d-ed183d7691d7','3400 N Fern Avenue',64)`;
await db.exec(`CREATE SCHEMA private;
CREATE TABLE public.ao_library_cards(id uuid DEFAULT gen_random_uuid() PRIMARY KEY, version integer DEFAULT 1, title text, what_text text DEFAULT '', why_text text DEFAULT '', how_text text DEFAULT '', required_output text DEFAULT '', documentation_note text DEFAULT '', est_hours_min numeric, est_hours_max numeric, lane text, stage_window text, team_needs_this boolean DEFAULT false, lock_rule text DEFAULT 'none', linked_template_task_ids uuid[] DEFAULT ARRAY[]::uuid[], code text UNIQUE, status text DEFAULT 'draft', card_group text DEFAULT '', event_triggered boolean DEFAULT false, opens_text text DEFAULT '', deadline_text text DEFAULT '', deadline_business_days integer, deadline_calendar_days integer, cutoff_rule text DEFAULT 'next_business_day_9am', cutoff_business_days integer DEFAULT 1, takeover_text text DEFAULT '', output_fields jsonb DEFAULT '[]', retired_at timestamptz, updated_by uuid, updated_at timestamptz DEFAULT now(), created_at timestamptz DEFAULT now(), once_per_owner boolean DEFAULT false, owner_needed boolean DEFAULT false, meeting_type text, repeat_rule text DEFAULT 'once',
 CONSTRAINT ao_library_cards_repeat_rule_check CHECK (((repeat_rule = ANY (ARRAY['once'::text, 'weekly_manual_close'::text, 'monthly_manual_close'::text, 'stay_manual_close'::text])) AND ((repeat_rule <> 'weekly_manual_close'::text) OR (meeting_type = 'weekly'::text)) AND ((repeat_rule <> ALL (ARRAY['monthly_manual_close'::text, 'stay_manual_close'::text])) OR (meeting_type IS NULL)))));
CREATE TABLE public.ao_library_card_history(id serial, card_id uuid, version integer, snapshot jsonb, changed_by uuid, changed_at timestamptz DEFAULT now());
CREATE TABLE public.audit_log(id uuid DEFAULT gen_random_uuid(), actor_id uuid, actor_label text, action text, entity_type text, entity_id uuid, entity_label text, reason text, before_value jsonb, after_value jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE public.owner_programs(id uuid PRIMARY KEY, archived_at timestamptz);
CREATE TABLE public.home(property_id uuid, program_id uuid, name text, n int);
CREATE TABLE public.ao_home_plan_cards(id uuid DEFAULT gen_random_uuid(), property_id uuid, program_id uuid, card_id uuid, owner_completed_at timestamptz, outcome text, notice_batch text);
CREATE TABLE public.ao_contributions(plan_card_id uuid); CREATE TABLE public.owner_work_saves(card_id uuid);
INSERT INTO home VALUES ${pairs};
INSERT INTO owner_programs SELECT DISTINCT program_id FROM home;
INSERT INTO ao_home_plan_cards(property_id,program_id) SELECT property_id,program_id FROM home, generate_series(1,n);
CREATE FUNCTION private.ao_add_plan_card(a uuid,b uuid,c uuid,o text,t uuid,j jsonb,x uuid) RETURNS uuid LANGUAGE sql AS $$ INSERT INTO public.ao_home_plan_cards(property_id,program_id,card_id,outcome,notice_batch) VALUES(a,b,c,o,current_setting('resolve.owner_release_batch',true)) RETURNING id $$;
CREATE FUNCTION public.ao_submit_card(a uuid,b jsonb) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN 'x' IN ('weekly_manual_close','monthly_manual_close','stay_manual_close') THEN 'r' END $$;
CREATE FUNCTION public.ao_edit_card_answer(a uuid,b jsonb,c jsonb) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN 'x' NOT IN ('weekly_manual_close','monthly_manual_close','stay_manual_close') THEN 'r' END $$;
CREATE FUNCTION public.ao_close_meeting_series(a uuid) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN 'x' IN ('weekly_manual_close','monthly_manual_close','stay_manual_close') THEN 'r' END $$;
INSERT INTO ao_library_cards(code,title,version,status,what_text,how_text) VALUES
 ('P05','Research recurring services for your home',3,'released',E'Intro.\n\nSteps:\n1. Select at least four categories','1. Select at least four categories'),
 ('N13','Build a maintenance calendar for your home',2,'released',E'Intro.\n\nSteps:\n1. List recurring items','1. List recurring items');`);
const P05 = (await db.query(`SELECT what_text,how_text FROM ao_library_cards WHERE code='P05'`)).rows[0];
await db.exec(`BEGIN;${readFileSync(P+"apply.sql","utf8")};COMMIT;`);
const q = async (s: string) => (await db.query(s)).rows;
console.log("cards", await q(`SELECT code,title,repeat_rule,status FROM ao_library_cards WHERE code LIKE 'A%' ORDER BY code`));
console.log("reworded", await q(`SELECT code,version,left(how_text,110) h FROM ao_library_cards WHERE code IN ('P05','N13')`));
console.log("perhome", await q(`SELECT h.name,h.n before,count(pc.*) after FROM home h JOIN ao_home_plan_cards pc USING(property_id,program_id) GROUP BY 1,2 ORDER BY 1`));
console.log("batchflag", await q(`SELECT notice_batch,count(*) FROM ao_home_plan_cards WHERE card_id IS NOT NULL GROUP BY 1`));
console.log("fn", await q(`SELECT proname, prosrc LIKE '%service_manual_close%' ok FROM pg_proc WHERE proname IN ('ao_submit_card','ao_edit_card_answer','ao_close_meeting_series')`));
console.log("history/audit", await q(`SELECT (SELECT count(*) FROM ao_library_card_history) h,(SELECT count(*) FROM audit_log) a`));
let again="ok"; try { await db.exec(`BEGIN;${readFileSync(P+"apply.sql","utf8")};COMMIT;`); again="ran twice!"; } catch(e:any){ again="second run refused: "+e.message; await db.exec("ROLLBACK"); }
console.log(again);
await db.exec(`BEGIN;${readFileSync(P+"undo.sql","utf8")};COMMIT;`);
console.log("after undo", await q(`SELECT (SELECT count(*) FROM ao_home_plan_cards WHERE card_id IS NOT NULL) added,(SELECT string_agg(code||':'||status,',') FROM ao_library_cards WHERE code LIKE 'A%') st`));
const back=(await db.query(`SELECT what_text,how_text FROM ao_library_cards WHERE code='P05'`)).rows[0];
console.log("P05 text restored", JSON.stringify(back)===JSON.stringify(P05));
