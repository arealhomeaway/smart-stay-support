import { expect,it } from 'bun:test';
import { assertAutoEnrollmentTarget } from '../active-owner-auto-enroll-target.server';
import { createFakeIntakeDb } from './fakeIntakeDb';
it('a caller cannot auto-enroll an inaccessible or archived home',async()=>{
 await expect(assertAutoEnrollmentTarget(createFakeIntakeDb().db,'home','caller')).rejects.toThrow('not available');
 const fake=createFakeIntakeDb({properties:[{id:'home',created_by:'caller',lifecycle_status:'onboarding',archived_at:'2026-12-10'}]});
 await expect(assertAutoEnrollmentTarget(fake.db,'home','caller')).rejects.toThrow('not available');
});
it('a newly added caller-owned home or saved Active Owner selection is accepted, not another unselected home',async()=>{
 const own=createFakeIntakeDb({properties:[{id:'home',created_by:'caller',lifecycle_status:'onboarding',archived_at:null}]});
 await assertAutoEnrollmentTarget(own.db,'home','caller');
 await expect(assertAutoEnrollmentTarget(own.db,'home','other')).rejects.toThrow('not been selected');
 const selected=createFakeIntakeDb({properties:[{id:'home',archived_at:null}],onboarding_projects:[{id:'project',property_id:'home',owner_type:'Active Owner',status:'active'}]});
 await assertAutoEnrollmentTarget(selected.db,'home','caller');
});