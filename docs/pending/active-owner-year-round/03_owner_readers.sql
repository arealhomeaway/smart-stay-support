-- Owner-safe mirrored maintenance and explicitly shared Ticket documents.
CREATE FUNCTION public.owner_home_work_orders(_program_id uuid,_property_ids uuid[],_preview boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $function$
WITH visible AS (
  SELECT property_id FROM private.owner_current_properties(_program_id,_property_ids,_preview)
), orders AS (
  SELECT w.id,w.property_id,w.linked_ticket_id,
    CASE WHEN w.status IN ('Created','In Progress','Finished','Approved','Closed','Deleted') THEN w.status ELSE 'Unknown' END AS status,
    w.scheduled_date,w.created_at,w.finished_at
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id
  JOIN public.breezeway_work_orders w ON w.property_id=v.property_id AND w.department='maintenance'
  WHERE w.status<>'Deleted'
), docs AS (
  SELECT d.id AS document_id,left(coalesce(d.original_filename,d.title,'File'),300) AS name,d.property_id,t.id AS ticket_id
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id
  JOIN public.tickets t ON t.property_id=v.property_id AND t.is_demo=p.is_demo
  JOIN public.documents d ON d.entity_type='ticket' AND d.entity_id=t.id AND d.property_id=t.property_id
    AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id AND d.is_demo=p.is_demo
  WHERE d.visibility='owner_shared' AND d.upload_status='stored' AND d.deleted_at IS NULL AND d.archived_at IS NULL
    AND (_preview OR public.owner_document_access(d.id,auth.uid()))
)
SELECT jsonb_build_object(
  'orders',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.scheduled_date DESC NULLS LAST,o.created_at DESC,o.id) FROM orders o),'[]'::jsonb),
  'ticketDocuments',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.document_id) FROM docs d),'[]'::jsonb)
) $function$;
REVOKE ALL ON FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean) TO authenticated,service_role;

-- Reservation-first stays. Only the saved Matched record links a clean; no nearest-date guessing.
CREATE FUNCTION public.owner_stay_records(_program_id uuid,_property_ids uuid[],_preview boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $function$
WITH visible AS (
  SELECT property_id FROM private.owner_current_properties(_program_id,_property_ids,_preview)
), stays AS (
  SELECT r.property_id,r.ownerrez_booking_id,r.arrival_on,r.departure_on
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id
  JOIN public.arrival_reservations r ON r.property_id=v.property_id
  WHERE coalesce(r.is_block,false)=false AND coalesce(r.is_test,false)=false
    AND lower(coalesce(r.status,'active')) NOT IN ('cancelled','canceled')
    AND coalesce(r.booking_type,'')<>'block'
    AND EXISTS(SELECT 1 FROM public.properties h WHERE h.id=r.property_id AND h.is_demo=p.is_demo)
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'property_id',s.property_id,'ownerrez_booking_id',s.ownerrez_booking_id,'arrival_on',s.arrival_on,'departure_on',s.departure_on,
  'match_state',m.state,'match_confidence',m.confidence,'clean_status',w.status,'clean_finished_at',coalesce(w.finished_at,dr.clean_completed_at),
  'reviewed_at',coalesce(cr.reviewed_at,dr.clean_reviewed_at),'review_outcome',cr.outcome,
  'shared_documents',coalesce(files.rows,'[]'::jsonb),'maintenance_ticket_refs',coalesce(refs.refs,'[]'::jsonb),
  'review_plan_card_id',review_card.id,'review_output_fields',review_card.output_fields
) ORDER BY s.departure_on DESC,s.ownerrez_booking_id),'[]'::jsonb)
FROM stays s
LEFT JOIN public.departure_clean_matches m ON m.property_id=s.property_id AND m.ownerrez_booking_id=s.ownerrez_booking_id AND m.state='matched'
LEFT JOIN public.breezeway_work_orders w ON w.id=m.breezeway_work_order_id AND w.property_id=s.property_id AND w.department='housekeeping'
LEFT JOIN LATERAL (
  SELECT r.reviewed_at,r.outcome,r.linked_ticket_ids,r.photo_document_ids FROM public.cleaning_reviews r
  WHERE r.property_id=s.property_id AND r.ownerrez_booking_id=s.ownerrez_booking_id ORDER BY r.reviewed_at DESC LIMIT 1
) cr ON true
LEFT JOIN LATERAL (
  SELECT r.clean_completed_at,r.clean_reviewed_at,r.attachment_document_ids FROM public.departure_reviews r
  WHERE r.property_id=s.property_id AND r.ownerrez_booking_id=s.ownerrez_booking_id ORDER BY r.created_at DESC LIMIT 1
) dr ON true
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object('document_id',d.id,'name',left(coalesce(d.original_filename,d.title,'File'),300)) ORDER BY d.id) AS rows
  FROM public.documents d JOIN public.owner_programs p ON p.id=_program_id
  WHERE d.property_id=s.property_id AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id
    AND d.visibility='owner_shared' AND d.upload_status='stored' AND d.deleted_at IS NULL AND d.archived_at IS NULL AND d.is_demo=p.is_demo
    AND (d.id=ANY(coalesce(cr.photo_document_ids,'{}'::uuid[])) OR d.id=ANY(coalesce(dr.attachment_document_ids,'{}'::uuid[])))
    AND (_preview OR public.owner_document_access(d.id,auth.uid()))
) files ON true
LEFT JOIN LATERAL (
  SELECT jsonb_agg(t.ref ORDER BY t.ref) AS refs FROM public.tickets t
  WHERE t.property_id=s.property_id AND t.category='maintenance' AND t.id=ANY(coalesce(cr.linked_ticket_ids,'{}'::uuid[]))
) refs ON true
LEFT JOIN LATERAL (
  SELECT pc.id,c.output_fields FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
  WHERE pc.program_id=_program_id AND pc.property_id=s.property_id AND c.code='A14' AND pc.join_outcome IN ('locked','open') LIMIT 1
) review_card ON true
$function$;
REVOKE ALL ON FUNCTION public.owner_stay_records(uuid,uuid[],boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.owner_stay_records(uuid,uuid[],boolean) TO authenticated,service_role;
