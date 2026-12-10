# Full test suite: December 10, 2026

Requested by Emily through the workspace assistant. Initial execution, then the approved test-fixture correction and rerun.

## Approved correction and rerun
- Changed only `src/lib/__tests__/manual-trackers-sql.test.ts`: the reminder fixture now derives its latest Thursday from Central time instead of UTC. Existing reminder/role assertions are retained.
- Added fixed winter and summer boundary cases asserting the exact previous/current Thursday around Central midnight; no production SQL or reminder schedule changed.
- Focused verification: all 17 tests passed, zero failed, 127 assertions.
- Full rerun started with the same two-worker isolated command below; results pending. Output and JUnit report are under `/tmp/dec10-full-suite-fixed/`.
- Updated `roadmap.md` to track the correction and pending rerun. No live database changes or publishing.

## Initial result (before correction)
| Item | Result |
|---|---|
| Complete run | Built as written: all 588 files, 5,377 tests, 442 seconds |
| Passed | 5,371 |
| Skipped | 5 existing skipped tests |
| Failed | 1 |
| All-green suite | Not built: one failure remains; no test or app code changed |

Command: `bun test --parallel=2 --isolate --max-concurrency=2 --reporter=junit --reporter-outfile=/tmp/dec10-full-suite/results.xml`

## Only failure
`src/lib/__tests__/manual-trackers-sql.test.ts:436`: “Needs you now: the Supervisor's records and scorecard, the Director's review and double checks”. Expected a `weekly_due` item, got none. Reproduced in an isolated single-test run, so this is not cross-file test contamination.

The fixture derives Thursday from `current_date`, using the isolated database's UTC date. At verification, UTC was Thursday December 10, while Central was Wednesday December 9 at 6:37 PM. It sets `first_due` to December 10, whose opening is midnight Central, still in the future. `trackers_waiting` correctly emits no reminder before that opening. The test needs a timezone-stable past/open date or controlled clock; production timing should not change to make this assertion pass.

## Existing skipped tests
- Canonical issue results/out-of-scope records/unsettled accounting.
- Canonical onboarding QA furnishing exclusions.
- Nested-subtask exclusion inheritance.
- Skipped-work reason separation.
- Native stage furnishing-child exclusions.

## Scope
Reviewed the complete test output, isolated failure and corresponding SQL rule. No live database writes, app code edits, test assertion changes or publishing. The previous full-suite uncertainty is resolved: execution is complete but the suite is not green. This does not verify the separate signed-in originating enrollment save.