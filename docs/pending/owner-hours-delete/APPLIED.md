# Homeowner hours Delete: applied and verified

Applied Dec 14, 2026 after Emily's exact approval, `Approved: apply owner-hours-delete`.

## Database
- Applied as migration `0422_owner_hours_delete` from the unchanged approved `apply.sql`.
- Live readback: `public.owner_delete_time_entry(uuid)` exists; authenticated execute = true; anonymous execute = false.
- One application audit row: `owner_hours_delete_applied`, entity label `owner-hours-delete`.
- The action archives the selected current entry and all earlier versions, with one `owner_time_entry_deleted` audit row per Delete. It does not physically remove entries or create owner notices.

## Real browser checks as the existing test homeowner
Checked the signed-in test homeowner on the active demo program for 101 Willow Way. Only synthetic entries created for this check were edited or deleted. Cassidy's real program was not used.

| Case | Result | Evidence |
|---|---|---|
| Desktop hours edit and Delete | Passed | Added 20 minutes for Dec 13; edited description, date to Dec 12 and time to 25 minutes; readback showed all three changes; Delete removed the edited entry and its original. |
| Phone hours edit and My history Delete | Passed | At 390 px, added 15 minutes for Dec 14; edited description, date to Dec 13 and time to 10 minutes; My history showed exactly one current version and no Original kept copy; Delete removed the chain. No horizontal overflow. |
| Staff-entered entry | Passed | A new five-minute staff-attributed demo entry showed Delete and no Edit in My history; the homeowner deleted it successfully. |
| Completed-card entry | Passed | A new 30-minute entry linked to the completed Track 10 comparable listings for four weeks plan card showed as Card with that title; phone Edit changed description, date to Dec 12 and time to 35 minutes; one current version remained; Delete removed the chain. Both pre-existing completed-card hour entries stayed current and unchanged. |
| Repeat/refusal practice | Passed | Earlier rolled-back practice refused a second Delete and refused a staff account; see `practice-results.md`. |

## Final live readback
- Nine synthetic hour versions from the browser checks are archived, all with reason `Deleted by homeowner`; zero remain current.
- Five homeowner Delete audit rows cover the five browser deletion chains.
- Test-program current totals returned to their pre-check fingerprint: 10 entries, 1,835 minutes.
- Cassidy's pre/post fingerprint stayed 21 current entries, 1,305 minutes. This check made no writes to her program.
- New demo-program owner notifications during the check: 0.
- New email log rows to the test homeowner during the check: 0.
- Browser page errors: 0. Latest automatic build: OK.
- Focused hours tests: 11 passed, zero failed.
- Full regression: running; result is recorded below when complete.

No code, permission, schedule, feature switch, real-home record, external service, or published version was changed by the verification. The only live data written was the approved database action, its application audit, and clearly marked demo-home synthetic test entries/history, which the homeowner Delete action archived.
