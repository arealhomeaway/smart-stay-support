# Leadership Home review

## Scope
Admin and Director Home now shows decision-focused team information rather than a personal coordinator work list. Coordinator Home stays unchanged. Read-only: no database changes, assignments, schedules, switches, emails or external sends. Publication was not requested for this change.

## Existing files changed
- `src/routes/_authenticated/dashboard.tsx`: previously mounted coordinator Home for all staff; now chooses the leadership view for Admin/Directors and preserves the staff view. Updated leaf metadata and removed an unsafe asserted user ID.
- `src/lib/shell-nav.ts`: previously returned home details to their natural collection; explicitly marked leadership drill-through now returns to Home, with normal navigation unchanged.
- `src/lib/page-guides.ts`: previously provided only the coordinator Home guide; adds the leadership page context to the existing global Help control.
- `src/lib/__tests__/shell-nav.test.ts`: adds the concrete leadership Home return rule without weakening existing navigation tests.
- `roadmap.md`: records this request and verification.

## New files
- `src/components/home/LeadershipHome.tsx`: uses caller-authenticated existing readers and browser reads under existing permissions. Independently loading sections, honest unavailable states, refresh, bounded important lists, details and shell links.
- `src/lib/leadership-home.ts`: read-only presentation over canonical Operations population/ownership and existing Onboarding schedule/setup rules.
- `src/lib/__tests__/leadership-home.test.ts`: verifies Admin/Director versus PC presentation, no backlog/demo/archive/onboarding pollution, no waiting-work overdue penalty, deduplicated important issues, canonical ownership and current onboarding scope.
- `src/components/home/AGENTS.md`: scoped architecture rule for this read-only lens.

## Information shown
| Requested element | Status |
|---|---|
| Team health at a glance | Built as written: Operations ticket totals and team breakdown, Onboarding schedule/setup, Active Owner attention and goal progress |
| Operations data and important issues | Built as written: urgent, escalated, past-due and unclaimed tickets with home context and recorded next actions |
| Onboarding data and details | Built as written: current homes, existing progress/status, handoff dates, PM setup and schedule concerns |
| Active Owner details | Built as written: current program status, included homes, reported hours, goal status, activity, days left and shared attention reasons |
| No personal coordinator list or photo banner | Built as written: leadership view contains neither; PCs retain their own Home |
| Useful, low-noise information | Built as written: up to six records per detail section; closed/archived and imported backlog do not enter Operations health; no fabricated scores, trends or suggested hours |

## Checks
- Code and live read-only counts checked. Signed in as the requester against real records in the local preview.
- Desktop 1280px and phone 390px: document width equals viewport width; no horizontal page overflow. Screenshots reviewed.
- A real ticket opens in the shared shell drawer and closes back to the same Home.
- A real Onboarding home and an Active Owner home open and return using the shell's Home breadcrumb/Back link.
- Refresh reloads the sections. A browser-only simulated ticket-read failure displays unavailable counts and a retry action, not zeros; other sections stay available.
- Team A and Team B links open their exact queues. The combined Operations link opens Oversight rather than defaulting to one team's queue.
- Live account readback confirms the requester has only Admin and zero open tickets owned through any canonical ownership field.
- 41 focused Home/navigation/guide tests passed. Automatic build/typecheck reports OK.
- Full suite covered 579 files in two-worker batches: 5,323 passed, five skipped and one failure on a new unavailable-count long-dash symbol. Replaced it with plain "Unavailable" wording and reran the entire failing batch plus Home/navigation: 142 passed, zero failed. Reconciled suite total is 5,324 passed and five skipped; this is not a second complete-suite run. Independent real-PC acceptance and the published website are not part of this check.

## Limits
- Team health is work state, not staff productivity scoring.
- Operations headline explicitly counts tickets, not separate review, booking or claim records. Their existing pages remain canonical.
- Active Owner metrics and Onboarding schedule facts reuse existing readers without redefining the rules or correcting stored data.
- The broader prior Operations walkthrough remains a separate outstanding task.