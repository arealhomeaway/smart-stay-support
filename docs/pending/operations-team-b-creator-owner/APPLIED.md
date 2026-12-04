# Applied: operations-team-b-creator-owner

Applied Dec 4, 2026 as migration `0405_operations_team_b_creator_owner` after Emily's exact approval.

## Preflight

- `sha256sum -c CHECKSUMS`: up, undo and README all OK.
- Live `auto_assign_ticket()` matched the captured undo definition before apply.
- Live function MD5 before: `12d93795b64829505f0a522554314841`.

## Readback

- Live function MD5 after: `f20d1b5e2463ae65cab68c3e809e792e`.
- The creator-only early return is present and still requires the signed-in caller to be the ticket creator, assignee and current action owner.
- The rest of the routing function remains the captured body.
- Audit action `apply_operations_team_b_creator_owner` was inserted with both fingerprints.
- Six isolated PGlite tests pass: creator retained, wrong-creator and wrong-owner markers refused, ordinary routing unchanged, Notion and closed behavior retained, exact undo.

No existing ticket, owner, clock, feature switch, schedule or external integration was changed. No external send or publication occurred.
