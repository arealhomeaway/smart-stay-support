-- Read only. Expect: 8 targets, 755 minutes, all current, one version each; 72 current entries, 7340 minutes; 8 kept entries current.
WITH t(id) AS (VALUES
 ('b393fa03-3002-4a36-8f2b-19dedc8b1725'::uuid),('f46e3ad7-f3c8-481b-98de-ee0be71c3aee'),('4fa84fdb-15f4-4de7-9a11-127cc8d6b90b'),
 ('316cc2cf-58e1-4ea0-a9a1-5623459038e0'),('fce7f92b-0cbb-4a35-9c1f-17424bda7a4a'),('e362050d-b36a-47e3-b594-cb1b0b1c203c'),
 ('2676000a-66f3-4f26-ba65-b85e05ea4991'),('cc2f3842-5fa7-4683-a60a-ae55cfeb6c1f')),
cur AS (SELECT e.* FROM public.owner_time_entries e WHERE e.program_id='c4f09fc4-7c10-4f35-964d-ed183d7691d7' AND e.archived_at IS NULL
 AND NOT EXISTS (SELECT 1 FROM public.owner_time_entries n WHERE n.amends_entry_id=e.id AND n.archived_at IS NULL))
SELECT (SELECT count(*) FROM cur) current_entries,(SELECT sum(minutes) FROM cur) current_minutes,
 (SELECT count(*) FROM cur JOIN t USING(id)) targets,(SELECT sum(minutes) FROM cur JOIN t USING(id)) target_minutes,
 (SELECT count(*) FROM cur JOIN t USING(id) WHERE amends_entry_id IS NOT NULL) targets_with_older_versions,
 (SELECT count(*) FROM cur WHERE entry_date=DATE '2026-11-28') nov28_entries;
