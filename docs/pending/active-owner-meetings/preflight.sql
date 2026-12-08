-- Read-only preflight for active-owner-meetings. Run immediately before applying.
BEGIN TRANSACTION READ ONLY;

DO $preflight$
DECLARE expected record;
BEGIN
  IF to_regprocedure('public.ao_close_meeting_series(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'The meeting-series close function already exists. Inspect it before applying.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='ao_library_cards' AND column_name IN ('meeting_type','repeat_rule')) THEN
    RAISE EXCEPTION 'The meeting metadata columns already exist. Inspect them before applying.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ao_library_cards WHERE code IN ('A60','A61','A62','A63','A64','A65')) THEN
    RAISE EXCEPTION 'One or more new meeting cards already exist.';
  END IF;
  IF (SELECT count(*) FROM public.ao_library_cards WHERE code='A31' AND status='released' AND retired_at IS NULL AND version=4 AND updated_by='98bd6696-4018-4965-b645-0471c5ae3925' AND updated_at='2026-11-06 18:12:19.183343+00') <> 1
     OR (SELECT count(*) FROM public.ao_library_cards WHERE code='A33' AND status='released' AND retired_at IS NULL AND version=3 AND updated_by='98bd6696-4018-4965-b645-0471c5ae3925' AND updated_at='2026-11-04 00:44:45.994129+00') <> 1 THEN
    RAISE EXCEPTION 'A31 or A33 has changed. The captured exact undo is no longer valid.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ao_library_card_history h JOIN public.ao_library_cards c ON c.id=h.card_id WHERE (c.code='A31' AND h.version=5) OR (c.code='A33' AND h.version=4)) THEN
    RAISE EXCEPTION 'The predecessor history changed. Stop and inspect.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
    WHERE c.code IN ('A31','A33') AND (pc.owner_completed_at IS NOT NULL OR pc.unlocked_at IS NOT NULL OR pc.expired_at IS NOT NULL OR pc.covered_reason IS NOT NULL OR pc.covered_source IS NOT NULL OR pc.covered_item_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'A predecessor card has started, finished or been covered. Stop and preserve its history.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A31','A33') AND (
    EXISTS(SELECT 1 FROM public.ao_contributions x WHERE x.plan_card_id=pc.id) OR
    EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.review_id=pc.owner_review_id) OR
    EXISTS(SELECT 1 FROM public.owner_request_messages x WHERE x.review_id=pc.owner_review_id))) THEN
    RAISE EXCEPTION 'A predecessor card has homeowner history. Stop and preserve it.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.owner_reviews r JOIN public.ao_home_plan_cards pc ON pc.owner_review_id=r.id JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A31','A33') AND r.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'A predecessor owner item is already archived. Stop and inspect.';
  END IF;

  FOR expected IN SELECT * FROM (VALUES
    ('public.ao_card_save(uuid,jsonb)','8f892f8e8fe78850c61d1885dff48db2d3c7d9b5e56e367b0b267a23c47d9246'),
    ('public.ao_edit_card_answer(uuid,jsonb,jsonb)','d10d2853a127c9d04fe4d360be5996e778468300cee0edf950ccc87550c1ad3f'),
    ('public.ao_owner_portal_plan(uuid)','b575c6ee33cbb79c1ff1acda2baa3aeb6059dd920336ab9069e36173a3828f25'),
    ('public.ao_submit_card(uuid,jsonb)','a23516d11ee3f26e7717aa335c6ebc176928aa51d401cb2fc386459f6adb5ec5'),
    ('public.ao_submit_card(uuid,jsonb,jsonb)','bf73f83a60aeaf9914c5cd54f633fea94e899597e3fe801110f71ccd8eede91d'),
    ('public.save_owner_card_work(jsonb)','61d43a37822db81c1861dcff344729b2d698f17116c1de590643a98608548df0'),
    ('public.ao_process_clocks(timestamp with time zone)','16952ae2e1c65dbe9eb9a54a4f4792dad2c063316ff5a3b013f541823222926e'),
    ('private.ao_add_plan_card(uuid,uuid,uuid,text,uuid,jsonb,uuid)','e6db2dd6d85bfc647c433788d3d7caee962a0a4c471e0c2080affb5a3bbc5de4'),
    ('private.ao_plan_outcomes(uuid,uuid[])','8da3188d953520ea6dcfa20ad95de3864c64af3f562ef981dd50116491b34ab3')
  ) AS v(signature,digest)
  LOOP
    IF to_regprocedure(expected.signature) IS NULL THEN
      RAISE EXCEPTION 'Expected function is missing: %', expected.signature;
    END IF;
    IF encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(expected.signature)),'UTF8')),'hex') <> expected.digest THEN
      RAISE EXCEPTION 'Function definition changed: %', expected.signature;
    END IF;
  END LOOP;
END $preflight$;

SELECT count(DISTINCT opp.property_id)::int AS enabled_homes,
  count(DISTINCT opp.program_id)::int AS programs,
  count(DISTINCT opp.property_id) FILTER (WHERE p.is_demo)::int AS demo_homes
FROM public.owner_program_properties opp
JOIN public.owner_programs op ON op.id=opp.program_id AND op.status='active' AND op.archived_at IS NULL
JOIN public.properties p ON p.id=opp.property_id
JOIN public.ao_home_plan_settings s ON s.property_id=opp.property_id AND s.automated
WHERE opp.archived_at IS NULL AND opp.inclusion_status='included';

SELECT c.code,c.version,c.status,count(pc.id)::int AS plan_rows
FROM public.ao_library_cards c LEFT JOIN public.ao_home_plan_cards pc ON pc.card_id=c.id
WHERE c.code IN ('A31','A33') GROUP BY c.id ORDER BY c.code;

ROLLBACK;
