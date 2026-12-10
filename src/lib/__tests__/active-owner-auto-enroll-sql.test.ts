import { beforeAll, afterAll, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const root='docs/pending/ao-auto-enroll/';
const read=(path:string)=>readFileSync(root+path,'utf8');
const PM='10000000-0000-4000-8000-000000000001', DIRECTOR='10000000-0000-4000-8000-000000000002';
const LOGIN='10000000-0000-4000-8000-000000000003', OTHER='10000000-0000-4000-8000-000000000004';
let db:PGlite;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA private;`+read('practice-schema.sql'));
 await db.exec(read('live-capture/is_onboarding_director.sql'));
 await db.exec(`CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,banned_until timestamptz);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_setting('request.jwt.claims',true)::jsonb->>'role'$$;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT current_setting('request.jwt.claims',true)::jsonb$$;
 CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_user_id AND role=_role)$$;
 CREATE FUNCTION public.is_internal_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1 AND role NOT IN('owner','vendor'))$$;
 CREATE FUNCTION private.is_synthetic_account() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT coalesce((SELECT email LIKE '%@synthetic.invalid' FROM auth.users WHERE id=auth.uid()),false)$$;
 CREATE FUNCTION private.owner_lifecycle_staff(boolean DEFAULT true) RETURNS uuid LANGUAGE plpgsql AS $$BEGIN IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR public.is_onboarding_director(auth.uid())) THEN RAISE EXCEPTION 'You do not have access to manage this owner program.';END IF;RETURN auth.uid();END$$;
 CREATE FUNCTION private.is_active_owner_authority(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT public.has_role($1,'admin') OR public.is_onboarding_director($1)$$;
 CREATE FUNCTION private.can_correct_actual_closing(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT public.has_role($1,'manager') OR public.is_onboarding_director($1)$$;
 CREATE FUNCTION private.owner_program_live(text) RETURNS boolean LANGUAGE sql AS $$SELECT $1 IN('active','target_reached')$$;
 CREATE FUNCTION private.demo_owner_link_ok(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
 CREATE FUNCTION public.owner_release_batch_begin() RETURNS void LANGUAGE plpgsql AS $$BEGIN PERFORM set_config('resolve.owner_release_batch','on',true); END$$;
 CREATE FUNCTION public.format_property_label(jsonb) RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('primary',$1->>'name')$$;
 CREATE FUNCTION public.owner_hours_eligibility(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"eligible":true}'::jsonb$$;
 INSERT INTO auth.users VALUES('${PM}','pm@arealhomeaway.com',NULL,NULL),('${DIRECTOR}','director@arealhomeaway.com',NULL,NULL),('${LOGIN}','owner@practice.example',NULL,NULL),('${OTHER}','other@arealhomeaway.com',NULL,NULL);
 INSERT INTO profiles(id,email,full_name) SELECT id,email,'Practice person' FROM auth.users;
 INSERT INTO user_roles(user_id,role) VALUES('${PM}','onboarding'),('${DIRECTOR}','onboarding'),('${LOGIN}','owner'),('${OTHER}','onboarding');
 INSERT INTO functional_roles(code,name,current_seat_holder) VALUES('director_onboarding','Director of Onboarding','${DIRECTOR}');
 INSERT INTO owner_task_templates(phase,stage,code,title,owner_action) VALUES('onboarding','before_closing','practice','Practice owner activity','Review');
 GRANT USAGE ON SCHEMA public,auth TO authenticated,service_role;
 `);
 for(const name of ['is_onboarding_director','create_owner_program','owner_lifecycle_program','change_owner_program','activate_owner_program','staff_link_owner_account','owner_release_summary','enroll_active_owner','active_owner_enrollment_step'])await db.exec(read('live-capture/'+name+'.sql'));
 // Mirror live public-schema defaults rather than assuming new tables start private.
 await db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated;`);
 await db.exec(read('apply.sql'));
 await db.exec(read('access-hardening.sql'));
});
afterAll(async()=>{await db.close()});
async function claims(actor:string|null=PM,role='service_role'){
 await db.query(`SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)`,[actor??'',JSON.stringify({sub:actor,role})]);
}
type Input={requestId:string;propertyId:string;ownerRecordId:string;name:string;email:string;closingDate:string|null;reason:string;notes:string;onboardingLead:null;operationsLead:null};
async function seed(email='',closing:string|null='2026-12-27',demo=false):Promise<Input>{
 const ownerRecordId=crypto.randomUUID(),propertyId=crypto.randomUUID();
 await db.query(`INSERT INTO property_owners(id,source_owner_id,name,email)VALUES($1::uuid,$1::text,'Practice owner',$2)`,[ownerRecordId,email]);
 await db.query(`INSERT INTO properties(id,name,owner_record_id,created_by,is_demo,lifecycle_status)VALUES($1,'Practice home',$2,$3,$4,'onboarding')`,[propertyId,ownerRecordId,PM,demo]);
 await db.query(`INSERT INTO onboarding_projects(property_id,owner_type,is_demo)VALUES($1,'Active Owner',$2)`,[propertyId,demo]);
 return {requestId:crypto.randomUUID(),propertyId,ownerRecordId,name:'Practice owner',email,closingDate:closing,reason:'',notes:'',onboardingLead:null,operationsLead:null};
}
const step=async(input:Input,key:string,actor=PM,account:string|null=input.email?LOGIN:null)=>{
 const out=(await db.query<{r:{programId:string;opened?:number;held?:boolean}}>(`SELECT active_owner_auto_enrollment_step($1,$2,$3,$4,$5) r`,[actor,input.requestId,key,input,account])).rows[0];
 if(!out)throw Error('No checkpoint');return out.r;
};
const full=async(input:Input)=>{await step(input,'prepare');for(const key of ['account','enrollment','closing','activation','onboarding','operating'])await step(input,key);if(input.email)await step(input,'welcome');};
it('a Project Manager finishes through real nested canonical calls without ever becoming a Director',async()=>{
 await claims();const input=await seed('owner@practice.example');
 const original=(await db.query<{d:string}>(`SELECT pg_get_functiondef('is_onboarding_director(uuid)'::regprocedure) d`)).rows[0]?.d;
 await full(input);
 expect((await db.query<{yes:boolean}>('SELECT is_onboarding_director($1) yes',[PM])).rows[0]?.yes).toBe(false);
 expect((await db.query<{d:string}>(`SELECT pg_get_functiondef('is_onboarding_director(uuid)'::regprocedure) d`)).rows[0]?.d).toBe(original);
 const p=(await db.query<{status:string;owner_user_id:string;activated_by:string;started_on:string}>(`SELECT status,owner_user_id,activated_by,started_on::text FROM owner_programs WHERE owner_record_id=$1`,[input.ownerRecordId])).rows[0];
 expect(p).toMatchObject({status:'active',owner_user_id:LOGIN,activated_by:PM,started_on:'2026-12-27'});
 expect((await db.query('SELECT 1 FROM active_owner_enrollment_contexts')).rows).toHaveLength(0);
});
it('missing email creates no login or welcome and the same request cannot duplicate a program or activities',async()=>{
 await claims();const input=await seed();await full(input);await full(input);
 expect((await db.query('SELECT 1 FROM owner_programs WHERE owner_record_id=$1',[input.ownerRecordId])).rows).toHaveLength(1);
 expect((await db.query(`SELECT 1 FROM owner_reviews WHERE property_id=$1`,[input.propertyId])).rows).toHaveLength(1);
 expect((await db.query(`SELECT 1 FROM owner_welcome_messages WHERE property_id=$1`,[input.propertyId])).rows).toHaveLength(0);
});
it('missing closing date keeps a real partial enrollment and never invents or activates a date',async()=>{
 await claims();const input=await seed('',null);await step(input,'prepare');await step(input,'account');await step(input,'enrollment');
 await expect(step(input,'closing')).rejects.toThrow('closing date is required');
 const p=(await db.query<{status:string;started_on:null}>(`SELECT status,started_on FROM owner_programs WHERE owner_record_id=$1`,[input.ownerRecordId])).rows[0];
 expect(p).toEqual({status:'draft',started_on:null});
 expect((await db.query('SELECT 1 FROM active_owner_enrollment_contexts')).rows).toHaveLength(0);
 const changed={...input,requestId:crypto.randomUUID(),closingDate:'2027-01-05'};await full(changed);
 expect((await db.query('SELECT 1 FROM owner_programs WHERE owner_record_id=$1',[input.ownerRecordId])).rows).toHaveLength(1);
});
it('a forged actor flag does not authorize the Project Manager to call canonical enrollment directly',async()=>{
 await claims(PM,'authenticated');await db.query(`SELECT set_config('resolve.ao_auto_enroll_actor',$1,false)`,[PM]);
 const input=await seed();await expect(db.query(`SELECT active_owner_enrollment_step($1,'prepare',$2,NULL)`,[input.requestId,input])).rejects.toThrow('Only the Onboarding Director');
 await expect(step(input,'prepare')).rejects.toThrow('only on the server');
});
it('account, owner identity and cross-actor retries are checked and failed capabilities disappear',async()=>{
 await claims();const input=await seed('owner@practice.example');await step(input,'prepare');
 await expect(step(input,'account',PM,OTHER)).rejects.toThrow('login does not match');
 await expect(step({...input,ownerRecordId:crypto.randomUUID()},'prepare')).rejects.toThrow('home changed');
 await expect(step(input,'prepare',OTHER)).rejects.toThrow('original enrollment details');
 expect((await db.query('SELECT 1 FROM active_owner_enrollment_contexts')).rows).toHaveLength(0);
});
it('owner/vendor/disabled actors and a home not selected for setup are refused',async()=>{
 await claims();const input=await seed();await expect(step(input,'prepare',LOGIN)).rejects.toThrow('enabled staff');
 await db.query('UPDATE auth.users SET banned_until=now()+interval \'1 day\' WHERE id=$1',[OTHER]);
 await expect(step(input,'prepare',OTHER)).rejects.toThrow('enabled staff');
 await db.query('UPDATE auth.users SET banned_until=NULL WHERE id=$1',[OTHER]);
 await db.query(`UPDATE onboarding_projects SET owner_type='Standard DFY',modules='{}' WHERE property_id=$1`,[input.propertyId]);
 await db.query(`UPDATE properties SET created_by=$1 WHERE id=$2`,[OTHER,input.propertyId]);
 await expect(step(input,'prepare')).rejects.toThrow('not been selected');
});
it('inherited public table grants cannot permit browser enrollment writes or truncation',async()=>{
 for(const role of ['anon','authenticated']) {
  for(const permission of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) {
   const row=(await db.query<{allowed:boolean}>(`SELECT has_table_privilege($1,'public.active_owner_enrollment_contexts',$2) allowed`,[role,permission])).rows[0];
   expect(row?.allowed).toBe(false);
  }
  for(const permission of ['INSERT','UPDATE','DELETE','TRUNCATE']) {
   const row=(await db.query<{allowed:boolean}>(`SELECT has_table_privilege($1,'public.active_owner_setup_items',$2) allowed`,[role,permission])).rows[0];
   expect(row?.allowed).toBe(false);
  }
 }
 expect((await db.query<{allowed:boolean}>(`SELECT has_table_privilege('authenticated','public.active_owner_setup_items','SELECT') allowed`)).rows[0]?.allowed).toBe(true);
 expect((await db.query<{allowed:boolean}>(`SELECT has_table_privilege('service_role','public.active_owner_enrollment_contexts','INSERT') allowed`)).rows[0]?.allowed).toBe(true);
});
it('service-only grants block browser calls and undo restores canonical bodies while keeping successful records',async()=>{
 await claims();const before=(await db.query('SELECT 1 FROM owner_programs')).rows.length;
 expect((await db.query<{allowed:boolean}>(`SELECT has_function_privilege('authenticated','active_owner_auto_enrollment_step(uuid,uuid,text,jsonb,uuid)','EXECUTE') allowed`)).rows[0]?.allowed).toBe(false);
 await db.exec(read('apply.undo.sql'));
 expect((await db.query('SELECT 1 FROM owner_programs')).rows).toHaveLength(before);
 expect((await db.query<{allowed:boolean}>(`SELECT has_function_privilege('service_role','active_owner_auto_enrollment_step(uuid,uuid,text,jsonb,uuid)','EXECUTE') allowed`)).rows[0]?.allowed).toBe(false);
 const input=await seed();await claims(PM,'authenticated');
 await expect(db.query(`SELECT active_owner_enrollment_step($1,'prepare',$2,NULL)`,[input.requestId,input])).rejects.toThrow('Only the Onboarding Director');
});