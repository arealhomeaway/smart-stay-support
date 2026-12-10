# Full test suite: December 10, 2026

Requested by Emily through the workspace assistant. Initial execution, then the approved test-fixture correction and rerun.

## Approved correction and rerun
- Changed only `src/lib/__tests__/manual-trackers-sql.test.ts`: the reminder fixture now derives its latest Thursday from Central time instead of UTC. Existing reminder/role assertions are retained.
- Added fixed winter and summer boundary cases asserting the exact previous/current Thursday around Central midnight; no production SQL or reminder schedule changed.
- Focused verification: all 17 tests passed, zero failed, 127 assertions.
- First full rerun completed: 5,372 passed, five skipped, one failed across 588 files (5,378 tests, 457 seconds). The corrected reminder test and new boundary test passed. The only failure was a portal-answer test exceeding the default five-second timeout; all 11 tests in that file subsequently passed alone, including the affected test in 1.44 seconds. Output and JUnit report are under `/tmp/dec10-full-suite-fixed/`.
- Second complete rerun used the same worker/isolation settings with `--timeout=15000` (no assertion changes). Result: 5,372 passed, five skipped, one failed across 588 files (5,378 tests, 434 seconds). Portal and reminder tests passed. Output and JUnit report are under `/tmp/dec10-full-suite-final/`.
- Second run's failure: `scorecard-capture-sql.test.ts:278` expects Waiting started/updated/ended order; when timestamps tie, `ORDER BY recorded_at, field, change` alphabetically orders ended before updated. All 20 tests in that file passed alone afterwards. This unrelated nondeterministic fixture was not edited; the full suite is not green.
- Updated `roadmap.md` to track the correction and pending rerun. No live database changes or publishing.

| Requested item | Status | Evidence |
|---|---|---|
| Correct Central-time reminder test | Built as written | 17 focused tests pass; passes in both full reruns |
| Rerun full suite | Built as written | Two complete runs of all 588 files |
| All-green suite | Not built | Latest run has one unrelated history-order failure; isolated reruns do not replace a clean full run |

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