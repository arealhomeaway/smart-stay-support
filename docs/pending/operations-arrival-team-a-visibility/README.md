# Team A arrival visibility

STAGED ONLY. Apply only after `Approved: apply operations-arrival-team-a-visibility`.

## What changes

- Team A coordinators can read all arrival checks, even if unclaimed or assigned to another coordinator. Membership comes from the active Guest Experience role catalog and its canonical holder/member check, never browser settings or shift clocks.
- Existing Admin, Manager, Director of Operations, Finance and Operations Supervisor arrival-read authority is retained. Team B coordinators do not receive arrival access, even if an arrival was previously assigned to them. Owners, vendors, Onboarding-only staff and unsigned callers are refused.
- One caller-authenticated list returns only the displayed home/address, check-in, booking time, stored progress and reminder fields. Reservations remain Admin-only through direct table access; no reservation policy is widened.
- The shared arrival reader and arrival table policy use the same permission rule. The reader carries progress and exact Guest informed references, so Team A does not need a separate own-ticket read to see the checklist.
- Test-only table reads keep the exact existing export-check exception, including its existing leadership access; the workspace/list still requires Team A or the existing arrival leadership roles and export-check permission. Archived/cleared checks are absent from the workspace/list; live and demo are separated. Open checks remain; completed checks drop after the check-in day.
- No ownership, assignment, deadlines, scorecard facts, answer/close authority, schedules, switches, files, emails or Breezeway sends change.

## Safety and apply

1. Run `sha256sum -c CHECKSUMS.sha256` from this folder.
2. Run `preflight.sql` read-only to match captured live definitions/ACLs/policy and require absent new functions.
3. Repeat isolated tests: `bun test src/lib/__tests__/arrival-team-a-visibility-sql.test.ts --timeout=30000`.
4. After the exact approval, apply `preflight.sql`, `01_visibility.sql` and `02_approval_audit.sql` in one transaction. Audit action `operations_arrival_team_a_visibility_applied`, approving Admin actor; no operational row edits or sends.
5. Read back policy/functions/ACLs and confirm records, owners and switches unchanged. Verify a signed-in Team A coordinator sees other/unclaimed arrivals and booking labels, and Team B is refused.

## Undo

Run `undo/01_visibility.sql` transactionally: exact captured reader/ACLs and arrival policy restored, only the two new read functions removed; no data/history removed. Do not apply undo without approval.

The frontend list waits for this package: it reports unavailable rather than inventing an empty count or bypassing access. Live Team A save/reload/close needs a separately authorized test arrival; existing completion authority is unchanged.

## Practice result

22 isolated apply and exact-undo tests passed. They verify Team A holder/pool access, unclaimed/other-owner arrivals, Team B refusal even on their own arrival, retained leadership access, narrow booking projection, exact guest-confirmation references, anonymous refusal, identity-impersonation refusal, inactive roles, live/demo separation and completed-check retention. The shared reader's grants and policy are restored exactly on undo; saved data/history are retained. No live permission change or coordinator sign-in is claimed before approval.
