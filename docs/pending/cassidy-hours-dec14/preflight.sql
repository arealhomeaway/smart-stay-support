-- Cassidy Loutos owner-confirmed corrections and written-list entries. Read only.
WITH p AS (
  SELECT '9fdad6ba-a752-458f-9ac6-b7a33193607c'::uuid AS id
), all_entries AS (
  SELECT e.* FROM public.owner_time_entries e JOIN p ON e.program_id=p.id
), current_entries AS (
  SELECT e.* FROM all_entries e
  WHERE e.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM all_entries n WHERE n.amends_entry_id=e.id AND n.archived_at IS NULL)
), package_ids AS (
  SELECT * FROM (VALUES
    ('d00319c4-7207-4167-a272-85defaad5805'::uuid),
    ('eb6701b6-18e6-460c-ad89-67491995ca21'::uuid),
    ('06e9b6ea-418b-455f-b04a-4497ba669606'::uuid),
    ('0c1a4b59-d6fa-48e4-9847-4147bda13e6a'::uuid),
    ('566919d9-39ad-46b1-9e20-12917d1434a5'::uuid),
    ('c2bc9fd0-058c-4a63-9ed1-fbf85b6756b1'::uuid),
    ('333410c8-afd6-4772-a310-301a8a08a9ae'::uuid),
    ('60f9fdef-5e4f-4d02-8773-7e2db4a20ee9'::uuid),
    ('3243c8f6-815d-4bf3-bf56-dd7af69ab483'::uuid),
    ('0de01332-a682-4dfe-a9c2-c5bc7afde4e9'::uuid)
  ) AS v(id)
)
SELECT 'program is active, real and owned by Cassidy' AS check, count(*)=1 AS ok
  FROM public.owner_programs o JOIN p ON o.id=p.id
  WHERE o.status='active' AND NOT o.is_demo AND o.owner_user_id='d482ef9c-e23c-44b9-b9fa-e06c274aa8c9'
UNION ALL SELECT 'exactly 13 stored entries before apply', count(*)=13 FROM all_entries
UNION ALL SELECT 'before total is 8 counted entries and 740 minutes', count(*)=8 AND sum(minutes)=740 FROM current_entries
UNION ALL SELECT 'Dec 5 duplicate is current and exact', count(*)=1 FROM all_entries
  WHERE id='eba50c39-7639-4a17-bf6b-30c8a912123b' AND entry_date=DATE '2026-12-05' AND minutes=60 AND archived_at IS NULL
    AND activity='Niko reviewed the floor plan and furniture plan in the adobe sheet. Additionally, he is researching items that should go in the house for a remote work station..'
UNION ALL SELECT 'Dec 1 floor-plan entry is retained in its expected chain', count(*)=1 FROM all_entries
  WHERE id='6873147c-d111-4a29-ae97-3e33f176e61b' AND entry_date=DATE '2026-12-01' AND minutes=60
    AND amends_entry_id='97b80de3-7c21-4f47-b40c-fa1408c5f12b' AND archived_at IS NULL
UNION ALL SELECT 'mood-board original and overwritten middle version match', count(*)=2 FROM all_entries
  WHERE (id='c3b6a375-d73a-4979-90bc-121d4ce88dbd' AND entry_date=DATE '2026-12-01' AND minutes=60
      AND activity='Cassidy reviewed the mood board design, researched the general pricing of the furniture to be installed, and then approved the mood board with the property manager.')
     OR (id='97b80de3-7c21-4f47-b40c-fa1408c5f12b' AND amends_entry_id='c3b6a375-d73a-4979-90bc-121d4ce88dbd' AND archived_at IS NULL)
UNION ALL SELECT 'estimate original is current at Dec 1, 20 minutes', count(*)=1 FROM all_entries e
  WHERE e.id='d1c5cd1e-5722-4ac8-8993-543ec761a36e' AND e.entry_date=DATE '2026-12-01' AND e.minutes=20 AND e.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM all_entries n WHERE n.amends_entry_id=e.id AND n.archived_at IS NULL)
UNION ALL SELECT 'all ten package IDs are unused', count(*)=0 FROM package_ids i JOIN public.owner_time_entries e ON e.id=i.id
UNION ALL SELECT 'no staff written-list entries already exist', count(*)=0 FROM all_entries
  WHERE correction_reason='Entered by staff on the owner''s behalf from her written list'
UNION ALL SELECT 'the one included home is active and matches the owner', count(*)=1
  FROM public.owner_program_properties opp JOIN public.properties h ON h.id=opp.property_id JOIN public.owner_programs o ON o.id=opp.program_id JOIN p ON o.id=p.id
  WHERE opp.property_id='cef6cc5e-9c71-4110-9261-6165c75d1adc' AND opp.inclusion_status='included'
    AND opp.archived_at IS NULL AND NOT opp.is_demo AND h.archived_at IS NULL AND NOT h.is_demo AND h.owner_record_id=o.owner_record_id
UNION ALL SELECT 'both live writer-identity guards are enabled', count(*)=2 FROM pg_trigger
  WHERE (tgrelid='public.owner_time_entries'::regclass AND tgname='owner_time_write_guard' AND tgenabled='O')
     OR (tgrelid='public.owner_program_events'::regclass AND tgname='owner_time_event_write_guard' AND tgenabled='O');

WITH all_entries AS (
  SELECT * FROM public.owner_time_entries WHERE program_id='9fdad6ba-a752-458f-9ac6-b7a33193607c'
), current_entries AS (
  SELECT e.* FROM all_entries e WHERE e.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM all_entries n WHERE n.amends_entry_id=e.id AND n.archived_at IS NULL)
)
SELECT count(*) AS counted_entries_before, sum(minutes) AS counted_minutes_before,
  concat(floor(sum(minutes)/60), ' hr ', lpad((sum(minutes)%60)::text, 2, '0'), ' min') AS before_total
FROM current_entries;
