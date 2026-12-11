-- 1) Restore the previous share rule (0416 body): re-run the CREATE OR REPLACE FUNCTION from drizzle/migrations/0416_ao_linked_step_files.sql.
DROP TRIGGER IF EXISTS enrollment_share_step_files ON public.owner_program_properties;
DROP FUNCTION IF EXISTS private.share_step_files_on_enroll();
UPDATE public.documents d SET visibility='internal' FROM public.audit_log a
 WHERE a.action='document_shared_with_owner' AND a.reason='Active Owner homes share every onboarding step file.' AND a.entity_id=d.id;
-- 2) Daniel Court A26 back to already covered; the card's review is archived, not deleted.
DO $u$ DECLARE a record; f text; BEGIN
  f:=current_setting('resolve.ao_engine_item_update',true); PERFORM set_config('resolve.ao_engine_item_update','on',true);
  FOR a IN SELECT * FROM public.audit_log WHERE action='ao_card_opened' AND reason='Open the floor plan card so the homeowner sees the floor plans.' LOOP
    UPDATE public.ao_home_plan_cards SET join_outcome='already_covered', owner_review_id=NULL, unlocked_at=NULL, unlocked_by=NULL,
      deadline_at=NULL, reminder_at=NULL, cutoff_at=NULL WHERE id=(a.before_value->>'planCardId')::uuid;
    UPDATE public.owner_reviews SET archived_at=now() WHERE id=a.entity_id;
  END LOOP;
  PERFORM set_config('resolve.ao_engine_item_update',coalesce(f,''),true);
END $u$;

-- 3) Put the Fern SOP index back on its step (still staff-only).
UPDATE public.documents d SET archived_at=NULL FROM public.audit_log a WHERE a.action='document_archived' AND a.reason='Not about this home; removed from the step before files become visible.' AND a.entity_id=d.id;
