-- Read only. Every row must say ok before applying homeowner-history-fix.
SELECT p.oid::regprocedure::text AS item, CASE WHEN md5(pg_get_functiondef(p.oid))=v.h THEN 'ok' ELSE 'CHANGED' END AS state
FROM (VALUES ('public.owner_update_time_entry(uuid,jsonb)','b8195a0c5ea91694bfe590db9313f969'),('public.save_owner_card_work(jsonb)','6bb9fa6f14ad4ce347cda0737856126f'),('public.read_owner_work_history(uuid)','14d8d4931d66a4a51c048b781a43a561')) v(f,h) JOIN pg_proc p ON p.oid=v.f::regprocedure
UNION ALL
SELECT f.e::text, CASE WHEN e.id IS NULL OR e.archived_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL)
 OR left((SELECT s.id::text FROM public.owner_work_saves s WHERE s.entry_id=f.e ORDER BY s.saved_at DESC LIMIT 1),8) IS DISTINCT FROM f.own THEN 'CHANGED' ELSE 'ok' END
FROM (VALUES
  ('82d95ac2-90e3-49db-8f05-2ef832b56521'::uuid,'c2d57299'),
  ('8db060f3-cadd-4957-899a-052b4c9d3c9a'::uuid,'d7ec2805'),
  ('d03ed24f-4f8e-48c0-8b76-0792b79be046'::uuid,NULL),
  ('527886ef-6e9a-4534-a3b6-dfdc6068aa0c'::uuid,NULL),
  ('468365ee-4b88-4cbd-a7b7-94703b221b7f'::uuid,NULL),
  ('33be8574-27fb-4dc5-998b-5780e1857592'::uuid,NULL),
  ('dd9ee1f6-6b56-4227-a0fe-53f0cba707e1'::uuid,NULL),
  ('75dad69d-797f-41a6-ace0-721efb8af35a'::uuid,NULL),
  ('77e37f1a-7710-489f-8fc6-51b2ab3ef6a8'::uuid,NULL),
  ('74bd9eb9-7eb3-469e-8e0a-20f282b310c2'::uuid,NULL),
  ('9897780a-c202-41d2-8f67-6dbdaf87d935'::uuid,'99ce99b9'),
  ('6a096d4e-d293-4f72-9bc6-939d41c1f2d4'::uuid,NULL),
  ('7817ddc6-6ea2-44d5-8490-6c91f59b1262'::uuid,NULL),
  ('5997a0ab-163a-4988-ad2c-a5dcdcb9e84f'::uuid,NULL),
  ('b393fa03-3002-4a36-8f2b-19dedc8b1725'::uuid,NULL),
  ('f46e3ad7-f3c8-481b-98de-ee0be71c3aee'::uuid,NULL),
  ('51ee4d28-59d1-4b33-b0ea-732c678e4b67'::uuid,NULL),
  ('4fa84fdb-15f4-4de7-9a11-127cc8d6b90b'::uuid,'b2a92aa0'),
  ('316cc2cf-58e1-4ea0-a9a1-5623459038e0'::uuid,'7f10c234'),
  ('fce7f92b-0cbb-4a35-9c1f-17424bda7a4a'::uuid,'042b53b3'),
  ('e362050d-b36a-47e3-b594-cb1b0b1c203c'::uuid,'1e06c998'),
  ('2676000a-66f3-4f26-ba65-b85e05ea4991'::uuid,'5d735f6f'),
  ('cc2f3842-5fa7-4683-a60a-ae55cfeb6c1f'::uuid,'577e9231')) f(e,own)
LEFT JOIN public.owner_time_entries e ON e.id=f.e;
