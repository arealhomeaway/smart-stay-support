# Application: December 10, 2026

Approved by Emily with **Approved: apply ao-auto-enroll**.

## Checked and applied
- All original package checksums passed before application.
- All ten preflight definition/ACL/absence checks passed against the shared live database.
- Original isolated canonical-enrollment rehearsal and affected tests: 39 passed.
- `0411_active_owner_auto_enroll` applied the staged package. The migration content matches `apply.sql`, apart from its trailing newline.
- Live readback found inherited public-schema default grants to `anon` and `authenticated`. Context RLS was enabled with no policies, so row access was blocked, but default table grants did not match the intended server-only access.
- `0412_active_owner_auto_enroll_access` removes those grants on contexts and restricts staff setup-item grants to SELECT. No row policies or business authority changed. Both applications have audit rows.
- The added isolated regression reproduces live default grants and checks denied SELECT/INSERT/UPDATE/DELETE/TRUNCATE on contexts, denied writes/TRUNCATE on setup items, and retained authorized reads/server writes. Final affected run: **40 passed, zero failed** across four files.
- All eight final live readback checks passed: table permissions, service-only action, unchanged Director helper, two audit entries, no residual contexts, nine existing programs, no setup items created.
- Preview automatic build reported OK after application and test edits.

## Status
| Element | Status | Evidence / remaining |
|---|---|---|
| Approved database package | Built as written | Installed with live readback and audit. |
| Effective server-only access | Built as written | Companion grant restriction compensates for inherited database defaults. |
| Full automatic setup experience | Partly | Signed-in originating home save/readback and full-production delivery/trigger practice remain unverified. No real home was changed to exercise setup. |
| Publication | Not built | Not requested or performed. Full regression is still incomplete. |

## Scope and files
- New generated migrations 0411/0412 and their journal/snapshot/type updates record the approved live schema.
- `src/lib/__tests__/active-owner-auto-enroll-sql.test.ts`: previously exercised canonical setup and action grants; now also reproduces default table grants and verifies restricted effective table privileges.
- `docs/pending/ao-auto-enroll/access-hardening.sql`: companion access correction, preserving the approved rules.
- `roadmap.md`: replaces absent/pending database-prerequisite claims with the application result, retaining save verification as open.
- This application does not publish, backfill homes, alter the five-minute schedule or switches, or invoke homeowner delivery. The existing welcome wording setting was already approved; it was not changed.
- Trace deletion and Outlook duplicate prevention were outside this approval and remain unchanged.

## Undo
`apply.undo.sql` restores captured canonical definitions and revokes the adapter, retaining records. Access restrictions remain in place; there is no reason to restore inherited browser write grants. Restore matching application code before resuming automatic setup after an undo.