SELECT md5(pg_get_functiondef('public.create_departure_review_from_clean(uuid)'::regprocedure))='01da06bcf698712d8369248178cae3d8' original_matches;
SELECT key,value,updated_at FROM app_settings WHERE key='departure_review_live_homes';
SELECT to_regprocedure('private.review_after_clean_match()') helper;
