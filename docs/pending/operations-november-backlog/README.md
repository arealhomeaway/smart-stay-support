# November imported backlog

Approval: `Approved: apply operations-november-backlog`. Not applied.

Captured Dec 7: 676 open real imports, 674 untouched; the two restarted in Resolve are excluded. Archive, never close or delete. Status, ownership, notes, claims, files and dates stay; archives leave live work lists. Closed history is excluded.

1. Verify CHECKSUMS.sha256. Run preflight.sql; stop on any changed row.
2. Set resolve.approved_actor to the approving Admin UUID in the applying transaction; up.sql validates the Admin role. Execute up.sql once in a transaction.
3. Read all 674 archive stamps and retained owners/statuses back; confirm two restarted tickets unchanged. No sends or schedule/switch changes.
4. Undo restores archive fields for only these exact IDs, refuses changed archive reasons, and retains all audit/activity. Existing updated_at trigger advances timestamps; undo never fabricates historic update times.

Practice: `bun test src/lib/__tests__/operations-backlog-package.test.ts`.
