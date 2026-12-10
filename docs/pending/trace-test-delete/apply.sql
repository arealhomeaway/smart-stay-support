-- Data-only, one transaction. Approval only: Approved: apply trace-test-delete.
-- This is the old onboarding test home, NEVER the active 5253 Tracey Jo Rd home.
DO $$
DECLARE target uuid:='ac28468b-02a2-44ef-b167-a9783b73936b'; actor uuid:='98bd6696-4018-4965-b645-0471c5ae3925';
 home public.properties; help public.help_tickets; protected jsonb; result jsonb;
BEGIN
 IF NOT public.has_role(actor,'admin') THEN RAISE EXCEPTION 'Approved Admin account changed.'; END IF;
 SELECT to_jsonb(p) INTO protected FROM public.properties p WHERE p.id='908cc8ce-268b-402c-a2aa-8c7aefb67975';
 IF protected IS NULL THEN RAISE EXCEPTION 'Protected live home is unavailable.'; END IF;
 SELECT * INTO home FROM properties WHERE id=target FOR UPDATE;
 IF NOT FOUND OR home.name IS DISTINCT FROM 'Test 345' OR home.address_line1 IS DISTINCT FROM '5253 Trace'
 OR home.lifecycle_status IS DISTINCT FROM 'onboarding' OR nullif(btrim(home.ownerrez_property_id),'') IS NOT NULL
 THEN RAISE EXCEPTION 'The approved test property changed. Nothing removed.'; END IF;
 IF md5(pg_get_functiondef('public.delete_onboarding_property'::regproc))<>'fb3592d23d74ac31b78cd64313a85090' THEN RAISE EXCEPTION 'Deletion function changed.'; END IF;
 SELECT * INTO help FROM help_tickets WHERE id='54e50aec-205b-4b40-8a9f-877127f4e137' FOR UPDATE;
 IF NOT FOUND OR help.property_id IS DISTINCT FROM target THEN RAISE EXCEPTION 'Help ticket link changed. Review before deletion.'; END IF;
 -- Preserve Help ticket #88 and all its messages, status and history. Only the obsolete home link is removed.
 UPDATE help_tickets SET property_id=NULL WHERE id=help.id;
 INSERT INTO help_ticket_events(ticket_id,kind,author_id,author_name,body)
 VALUES(help.id,'note',actor,'Admin','Linked test home 5253 Trace was removed at the Admin request. This Help ticket and all its history are retained.');
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor::text,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 -- Canonical safety is rechecked AFTER unlinking Help, in the SAME transaction.
 -- Any remaining protected record aborts and restores the Help link/history too.
 result:=public.delete_onboarding_property(target,'5253 Trace, Greenwood, IN 46142-9648','Admin requested removal of the old Test 345 onboarding property. The distinct live Tracey Jo Rd property is retained.');
 IF protected IS DISTINCT FROM (SELECT to_jsonb(p) FROM public.properties p WHERE id='908cc8ce-268b-402c-a2aa-8c7aefb67975') THEN RAISE EXCEPTION 'The protected live home changed; rolled back.'; END IF;
END $$;