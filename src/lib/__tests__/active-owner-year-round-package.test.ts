import { it, expect } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

it('rehearses the approved year-round package, six-home repairs, repeat saves, correction and exact guarded undo in isolation',async()=>{
const root='docs/pending/active-owner-year-round/';
const read=(s:string)=>readFileSync(root+s,'utf8');
const db=new PGlite();
const schema=read('practice-schema.sql');
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA private;CREATE SCHEMA auth;`+schema);
await db.exec(`
ALTER TABLE public.properties ADD PRIMARY KEY(id);
ALTER TABLE public.ao_home_plan_cards ADD PRIMARY KEY(id);
ALTER TABLE public.owner_work_saves ADD PRIMARY KEY(id);
ALTER TABLE public.owner_time_entries ADD PRIMARY KEY(id);
ALTER TABLE public.ao_library_cards ADD PRIMARY KEY(id);
ALTER TABLE public.ao_library_cards ADD CONSTRAINT ao_library_cards_repeat_rule_check CHECK(repeat_rule IN('once','weekly_manual_close'));
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;
CREATE FUNCTION private.business_today() RETURNS date LANGUAGE sql STABLE AS $$SELECT coalesce(nullif(current_setting('test.today',true),'')::date,'2027-01-04'::date)$$;
CREATE FUNCTION private.ao_is_editor(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT $1='10000000-0000-4000-8000-000000000004'::uuid$$;
CREATE FUNCTION private.is_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT private.ao_is_editor($1)$$;
CREATE FUNCTION public.is_internal_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT private.is_staff($1)$$;
CREATE FUNCTION private.is_synthetic_account() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
CREATE FUNCTION private.owner_current_property_for_actor(uuid,uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT $1 IN('10000000-0000-4000-8000-000000000001'::uuid,'10000000-0000-4000-8000-000000000002'::uuid)$$;
CREATE FUNCTION private.owner_program_readable(uuid,uuid,boolean) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT private.owner_current_property_for_actor($1,NULL,$2) OR ($3 AND private.is_staff($1))$$;
CREATE FUNCTION private.owner_current_properties(uuid,uuid[],boolean) RETURNS TABLE(property_id uuid) LANGUAGE sql STABLE AS $$SELECT h.id FROM public.properties h WHERE h.id=ANY($2) AND private.owner_program_readable(auth.uid(),$1,$3)$$;
CREATE FUNCTION private.lock_owner_time_program(uuid,uuid,boolean,boolean) RETURNS public.owner_programs LANGUAGE plpgsql AS $$DECLARE p public.owner_programs;BEGIN IF NOT private.owner_current_property_for_actor($2,NULL,$1) THEN RAISE EXCEPTION 'Not allowed';END IF;SELECT * INTO p FROM public.owner_programs WHERE id=$1;RETURN p;END$$;
CREATE FUNCTION public.owner_document_access(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION private.ao_add_business_days(date,int) RETURNS date LANGUAGE sql AS $$SELECT $1+$2$$;
CREATE FUNCTION private.ao_central(date,int) RETURNS timestamptz LANGUAGE sql AS $$SELECT $1::timestamptz$$;
CREATE FUNCTION private.owner_time_recent_repeat(uuid,uuid,date,int,text,text,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION public.post_home_chat_message(uuid,text,text,jsonb,uuid[]) RETURNS uuid LANGUAGE sql AS $$SELECT gen_random_uuid()$$;
CREATE FUNCTION private.record_homeowner_update(uuid,uuid,text,uuid,text,uuid,text,text,uuid DEFAULT NULL) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
`);
for(const f of ['ao_unlock','ao_add_plan_card','ao_submit_card','ao_submit_card_with_files','ao_edit_card_answer','ao_close_meeting_series','owner_update_time_entry','save_owner_card_work','read_owner_work_history','ao_owner_portal_plan'])await db.exec(read('live-capture/'+f+'.sql'));
await db.exec(`CREATE FUNCTION public.log_owner_time_entry(jsonb,uuid[]) RETURNS uuid LANGUAGE plpgsql AS $$DECLARE eid uuid;BEGIN
 INSERT INTO public.owner_time_entries(program_id,owner_user_id,entry_date,minutes,activity,review_id,phase,is_demo,attested) VALUES(($1->>'programId')::uuid,auth.uid(),($1->>'entryDate')::date,($1->>'minutes')::int,$1->>'activity',nullif($1->>'reviewId','')::uuid,$1->>'phase',false,true) RETURNING id INTO eid;RETURN eid;END$$;`);
const homes=['61d75516-d1ea-43b4-a8f9-f2476393c516','2ac3120b-cec9-4735-b4b6-c130bdab63fd','cef6cc5e-9c71-4110-9261-6165c75d1adc','bacd3693-5a52-4ec0-a560-1281aadac37e','79319968-80c9-4f00-b6c9-608c0b1881dc','9de75678-9e34-4219-a186-ed0da15f0092',...Array.from({length:3},(_,i)=>`20000000-0000-4000-8000-00000000000${i+1}`)];
const program='30000000-0000-4000-8000-000000000001';const record='40000000-0000-4000-8000-000000000001';
await db.exec(`CREATE TABLE public.owner_program_properties(program_id uuid,property_id uuid,inclusion_status text,archived_at timestamptz,is_demo boolean);
INSERT INTO public.owner_programs(id,owner_record_id,is_demo,status)VALUES('${program}','${record}',false,'active');`);
for(const home of homes)await db.exec(`INSERT INTO public.properties(id,name,is_demo,owner_record_id)VALUES('${home}','Synthetic home',false,'${record}');INSERT INTO public.ao_home_plan_settings(property_id,automated)VALUES('${home}',true);INSERT INTO public.owner_program_properties VALUES('${program}','${home}','included',NULL,false);`);
for(const home of homes.slice(0,3))await db.exec(`INSERT INTO public.onboarding_projects(property_id,status,project_manager)VALUES('${home}','active','10000000-0000-4000-8000-000000000004');`);
await db.exec(`INSERT INTO public.onboarding_template_tasks(id,title,stage,role,offset_unit,is_required)VALUES('cc81839b-69c4-4953-a46b-10bad4b44147','Select essentials list and modify for additional bathrooms','fieldwork_setup_review','onboarding_project_manager','calendar',true);`);
const codes=['N10','A14','P03','P04','N02'];for(const code of codes)await db.query(`INSERT INTO public.ao_library_cards(id,code,title,lock_rule,repeat_rule,lane,stage_window,version,status)VALUES(gen_random_uuid(),$1,$1,'until_linked_step_done','once','flexible','anytime',1,'released')`,[code]);
const essential=['98ddfca4-3aca-4468-bd6f-9c745f620f64','5d1edf36-cb82-43ac-9077-b28f4ba4e9e9','a966bcbf-7d32-48c8-9b0c-128fed5d5885','e9e3690d-5034-4ba7-85f8-86c21e74e1cd','ac1a74d2-654d-4f95-af3b-7262a572e711','c421e297-69a6-478b-bbfa-ea1705447a3d'];
for(let i=0;i<6;i++)await db.query(`INSERT INTO public.ao_home_plan_cards(id,property_id,program_id,card_id,card_version,join_outcome)SELECT $1,$2,$3,id,1,'locked' FROM public.ao_library_cards WHERE code=$4`,[essential[i],homes[Math.floor(i/2)],program,i%2?'P04':'P03']);
const appliance=['ab29149c-092b-4f19-b199-8569c0fbaeb8','68b098cb-0788-4502-9c60-b4aeec533343','4cf20c5f-4058-4ec0-bb03-191d340a4c5f'];
for(let i=0;i<3;i++)await db.query(`INSERT INTO public.ao_home_plan_cards(id,property_id,program_id,card_id,card_version,join_outcome)SELECT $1,$2,$3,id,1,'locked' FROM public.ao_library_cards WHERE code='N02'`,[appliance[i],homes[i+3],program]);
for(const [idx,home]of homes.entries())for(const code of idx<6?['N10','A14']:['N10'])await db.query(`SELECT private.ao_add_plan_card($1,$2,(SELECT id FROM public.ao_library_cards WHERE code=$3),'locked',NULL,NULL,NULL)`,[home,program,code]);
console.log('Synthetic baseline prepared');
await db.exec(read('preflight.sql'));console.log('Preflight passed');
await db.exec(read('up.sql'));console.log('Full staged package applied to isolated schema');
const repairs=(await db.query<{tasks:number;verifications:number}>(`SELECT (SELECT count(*)::int FROM public.onboarding_tasks WHERE status='open' AND completed_at IS NULL) tasks,(SELECT count(*)::int FROM public.ao_appliance_verifications WHERE status='pending') verifications`)).rows[0];expect(repairs).toEqual({tasks:3,verifications:3});

await db.exec('BEGIN');
await db.exec(`SELECT set_config('test.uid','10000000-0000-4000-8000-000000000001',false);INSERT INTO public.guest_feedback(property_id,submitted_at,stay_end,is_demo)VALUES('${homes[0]}','2026-12-27T18:00Z','2026-12-27',false);`);
const card=(await db.query<{id:string}>(`SELECT pc.id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE pc.property_id=$1 AND c.code='N10'`,[homes[0]])).rows[0];if(!card)throw Error('No card');
const first={saveKey:crypto.randomUUID(),programId:program,cardId:card.id,source:'plan',propertyIds:[homes[0]],minutes:0,entryDate:'2026-12-27',activity:'Reviewed guest feedback',values:{sourceMonth:'2026-12',activity:'Reviewed guest feedback'},files:[],paths:[],mode:'save'};
await db.query('SELECT public.save_owner_card_work($1)',[first]);console.log('Initial monthly zero-time save passed');
const result=(await db.query<{work_day:string}>('SELECT work_date::text AS work_day FROM public.owner_work_saves WHERE id=$1',[first.saveKey])).rows[0];if(result?.work_day!=='2026-12-27')throw Error('Date lost');
let duplicate=false;await db.exec('SAVEPOINT duplicate_test');try{await db.query('SELECT public.save_owner_card_work($1)',[{...first,saveKey:crypto.randomUUID(),mode:'add'}]);}catch(e){duplicate=true;await db.exec('ROLLBACK TO SAVEPOINT duplicate_test');}if(!duplicate)throw Error('Duplicate allowed');console.log('Duplicate month refused');

await db.exec(`INSERT INTO public.guest_feedback(property_id,submitted_at,stay_end,is_demo)VALUES('${homes[0]}','2027-01-02T18:00Z','2027-01-02',false);`);
const timed={...first,saveKey:crypto.randomUUID(),minutes:30,entryDate:'2027-01-02',activity:'Reviewed January guest feedback',values:{sourceMonth:'2027-01',activity:'Reviewed January guest feedback'},mode:'add'};
await db.query('SELECT public.save_owner_card_work($1)',[timed]);console.log('Next monthly session passed');
const zero={...timed,saveKey:crypto.randomUUID(),editSaveId:timed.saveKey,minutes:0,activity:'Corrected January guest feedback time',mode:'add'};
await db.query('SELECT public.save_owner_card_work($1)',[zero]);console.log('Timed-to-zero correction passed');
const current=(await db.query<{n:number}>(`SELECT coalesce(sum(minutes),0)::int n FROM public.owner_time_entries e WHERE NOT EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL)`)).rows[0];if(current?.n!==0)throw Error('Old time remained counted');
let undoRefused=false;await db.exec('SAVEPOINT undo_activity');try{await db.exec(read('undo.sql'));}catch(e){undoRefused=true;await db.exec('ROLLBACK TO SAVEPOINT undo_activity');}if(!undoRefused)throw Error('Undo removed activity');console.log('Undo refused homeowner activity');
await db.exec('SAVEPOINT foreign_owner');await db.exec(`SELECT set_config('test.uid','10000000-0000-4000-8000-000000000003',false)`);
let refused=false;try{await db.query('SELECT public.save_owner_card_work($1)',[{...first,saveKey:crypto.randomUUID()}]);}catch(e){refused=true;await db.exec('ROLLBACK TO SAVEPOINT foreign_owner');}if(!refused)throw Error('Unrelated owner saved');console.log('Unrelated owner refused');
await db.exec(`SELECT set_config('test.uid','10000000-0000-4000-8000-000000000004',false)`);
let fileRefused=false;await db.exec('SAVEPOINT no_file');try{await db.query('SELECT public.ao_complete_appliance_verification($1,$2,$3)',['b1000000-0000-4000-8000-000000000001','Checked appliances',[]]);}catch(e){fileRefused=true;await db.exec('ROLLBACK TO SAVEPOINT no_file');}if(!fileRefused)throw Error('Appliance opened without file');console.log('Appliance evidence gate refused missing files');
await db.exec(`INSERT INTO public.documents(id,property_id,entity_type,entity_id,upload_status,visibility,owner_recipient_program_id,owner_recipient_id,is_demo)VALUES('50000000-0000-4000-8000-000000000001','${homes[3]}','property','${homes[3]}','stored','owner_shared','${program}','${record}',false);`);
await db.query('SELECT public.ao_complete_appliance_verification($1,$2,$3)',['b1000000-0000-4000-8000-000000000001','Checked existing appliance labels',[{document_id:'50000000-0000-4000-8000-000000000001',name:'Label'}]]);
const verification=(await db.query<{status:string}>("SELECT status FROM public.ao_appliance_verifications WHERE id='b1000000-0000-4000-8000-000000000001'")).rows[0];if(verification?.status!=='completed')throw Error('Verification not saved');console.log('Verified shared appliance records unlocked card');
await db.exec('ROLLBACK');
await db.exec(read('undo.sql'));console.log('Full unused undo passed');



await db.close();
},30000);
