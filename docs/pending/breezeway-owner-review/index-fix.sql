-- Follow-up to the approved breezeway-owner-review application.
-- Covers the mapping foreign key reported by the database performance advisor.
CREATE INDEX breezeway_review_events_mapping ON public.breezeway_review_events(mapping_id);
