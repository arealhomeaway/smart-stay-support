-- Expect files=3, trigger=0
SELECT (SELECT count(*) FROM documents WHERE id IN ('ea94bc64-a099-49a2-a414-684bed66d109','9d8bd3b7-8ec0-4331-a7d6-1a154494368b','b5f197b4-1ed9-4120-8930-cffd97f7c53f') AND visibility='internal' AND upload_status='stored' AND deleted_at IS NULL AND archived_at IS NULL) files,
 (SELECT count(*) FROM pg_trigger WHERE tgname='documents_share_ao_linked_step') trigger;
