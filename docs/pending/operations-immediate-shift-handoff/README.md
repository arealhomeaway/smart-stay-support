# Immediate Operations shift handoff

Approval: `Approved: apply operations-immediate-shift-handoff`. Not applied.

Extends the canonical end_my_shift transaction for the new immediate:true payload. No direct-update fallback. New page remains disabled until readiness exists. Each row or all rows transfer immediately to the server-rechecked schedule receiver. Notes optional. History attributes the transfer to the sender, never fabricates receiver acceptance. Existing lunch/legacy payloads and department/home acceptance stay unchanged. Existing deadlines and next step remain.

Preflight: compare current function text/ACL with captured-function.sql; capture shift_handoff_defaults unchanged. Apply up.sql in one transaction only after exact approval. Read back text/ACL and audit the approval. Undo reinstalls the exact captured definition/ACL; readiness is revoked/false. No existing handoff is rewritten by apply or undo.

Practice: `bun test src/lib/__tests__/operations-immediate-handoff-sql.test.ts`.
