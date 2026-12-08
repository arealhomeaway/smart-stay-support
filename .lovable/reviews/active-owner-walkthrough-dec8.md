# Active Owner walkthrough and release check, December 8

## Checked

- Current code, live database and Rachel's actual program through the supported Admin **Preview as homeowner** control, desktop and 390px phone. This is a real-data read-only preview, not sign-in as Rachel.
- Work at your home: 19 mirrored maintenance work orders, all displayed. Rachel has no maintenance Tickets in the enrolled home. Status and dates are readable; these standalone rows currently use the generic title **Maintenance work**, not full Breezeway descriptions or private comments.
- Stay records: loads successfully and truthfully shows no stays. The live reservation and feedback counts for Rachel's home are both zero. No cleaning record was fabricated or matched by date guessing.
- Monthly pricing review: opens with the real month selector, guidance, notes, Date, actual hours and explicit series-close control. Post-Handoff guidance includes email scheduling, preparation and after-meeting logging. The new images render on both sizes.
- Monthly guest-feedback and after-stay cards are present but not actionable until real feedback/stay sources exist, as the approved plan requires. They are released, not waiting on a staff prerequisite; no source was invented to manufacture hours.
- Home/back links work. Desktop/phone pages have no horizontal overflow and no browser runtime exceptions.
- Home shows **2026 work year: 87 hrs**. Live readback shows 45 current entries totaling 87 hours, all with `review_status=submitted`. These are **not staff-verified hours**. Earlier claims of 86 verified hours should not be repeated.

## Corrections made during the walkthrough

| Existing file | Before | Now |
|---|---|---|
| `src/lib/owner-home-records.functions.ts` | Detached the authenticated client's RPC method, causing both pages to fail with an undefined receiver. | Uses a server-only receiver-preserving helper for the same caller, arguments and database readers. No access-rule change. |
| `qa/homeowners-render.fixture.tsx` | Replaced entire framework exports with incomplete mocks; the framework could no longer import RouterProvider. | Preserves framework exports and mocks only the hooks needed for the same four permission assertions. |
| `src/lib/__tests__/owner-portal-look.test.ts` | Expected the pre-meeting group and local JPEGs only. | Asserts the original group plus the six approved meetings; checks unique local photos or CDN asset IDs. |
| `src/lib/owner-card-photos.ts` | Only supported local JPEGs; seven new card types had no individual image. | Also resolves CDN pointers for the six meeting types and monthly pricing. Existing images unchanged. |
| `roadmap.md` | Previous walkthrough and full-suite checks remained unfinished. | Tracks this requested walkthrough, regression run and approved publishing. |

Added a focused receiver/error regression file, a server-only helper and seven distinct photo pointers. No live rows, permissions, switches, schedules, external messages or staff verifications were changed during this walkthrough.

## Save and year-boundary verification limits

No hours or answers were written into Rachel's real program. Preview Save is correctly disabled. The isolated package tests exercise canonical saves, a December 27 work date entered January 4, repeated monthly sessions, duplicate-source rejection, timed-to-zero correction, owner isolation and guarded undo. Pure tests verify separate 2026/2027 totals. A real-owner save/readback in the browser has **not** been performed and cannot be claimed from this read-only preview; Rachel also has no real stay/feedback source for those flows yet.

## Security and publishing

- Fresh backend scan: two existing warnings, Home Profile save and onboarding deletion; no Critical findings in that scan. They remain unchanged.
- Separate dependency advisory check reports High/Moderate advisories in existing dependencies, including undici, ws, source-map-js, js-yaml and zod. No dependency upgrades were requested or performed. Do not describe this release as security-clean. A deeper application security review remains available separately.
- Applied reader prerequisites exist. Email job readback at 22:30 showed completed runs and zero unfinished jobs; recheck immediately before publishing.
- Automatic preview build/typecheck passed after reader and image fixes.
- Final full suite: 585 test files, 5,353 passed, zero failed, five skipped; two capped runners, complete batch logs under `/tmp/owner-year-round-full-suite/`. No test assertions were weakened. Reader fixes, fixture compatibility and the missing individual card photos resolved the three first-run failures.
- December 8 at 22:36 UTC: fresh backend scan still has two warnings and no Critical findings; zero unfinished email jobs, last completed at 22:35:10 UTC; both readers and released A66 prerequisite present. Existing dependency advisories remain unchanged. Publishing is outside the prohibited Central-time window.
- Requesting publish is not proof that deployment has completed.

## Status

| Item | Status | Evidence or limit |
|---|---|---|
| Rachel's Work at your home walkthrough | Built as written | 19 real rows; desktop and phone checked. |
| Rachel's Stay records walkthrough | Built as written | Successful honest empty state; no real stays available. |
| Repeat cards and meeting guidance | Built as written | Pricing opens; the two source-dependent cards are visible and wait for real sources. |
| Year-round save walkthrough | Partly | Real yearly display and isolated saves checked; no browser save as a real owner. |
| Full regression suite | Built as written | 585 files; 5,353 passed, zero failed, five skipped. |
| Publish request | Built as written | Scheduled for https://smart-stay-support.lovable.app after passing tests and safety recheck. Deployment completion not confirmed. |