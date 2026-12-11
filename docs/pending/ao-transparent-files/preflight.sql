-- Expect files=4, daniel=1, enroll_trigger=0
SELECT (SELECT count(*) FROM documents d JOIN onboarding_tasks t ON t.id=d.entity_id JOIN owner_program_properties e ON e.property_id=t.property_id AND e.archived_at IS NULL
  JOIN owner_programs p ON p.id=e.program_id AND p.archived_at IS NULL AND p.status<>'closed'
  WHERE d.entity_type='onboarding_task' AND d.visibility='internal' AND coalesce(d.requested_from,'')<>'owner' AND d.deleted_at IS NULL) files,
 (SELECT count(*) FROM ao_home_plan_cards x JOIN ao_library_cards l ON l.id=x.card_id WHERE x.property_id='2ac3120b-cec9-4735-b4b6-c130bdab63fd' AND l.code='A26' AND x.join_outcome='already_covered' AND x.owner_review_id IS NULL) daniel,
 (SELECT count(*) FROM pg_trigger WHERE tgname='enrollment_share_step_files') enroll_trigger;
