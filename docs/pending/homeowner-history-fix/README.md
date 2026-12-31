# Homeowner history: opportunity, links and files stay with every entry

**Applied Dec 31, 2026 after Emily's approval.** Migration `0432_homeowner_history_fix` and all 23 repairs are live. The app code is saved but not published.

## What was wrong
1. An edit from "Your hours" on Home made a new version without the opportunity, link and files saved with it.
2. Home showed only the words, and My history hid notes, extra links and file names.
3. Homeowners could not open files sent through the older hours form: only staff may read the row behind them. 23 real entries in 6 households carry such files.
4. The November form never saved which opportunity an entry answered.

## Applied, in order (Dec 31)
1. `preflight.sql`: 26 of 26 checks said ok.
2. `rules.sql`: applied as `0432_homeowner_history_fix`.
3. `repair.sql`: 23 connections and 23 audit rows added; 16 November links and 7 restored versions.
4. Publish the app: not done; needs Emily's separate approval.

## Live result
- Rachel Ramsey's two missing document links are on the latest saved records again.
- The Ramseys still have 72 current entries and 7,340 minutes (122.33 hours).
- The repair's transaction guard confirmed that owner notices, emails, chat messages, saved answers, hours rows, dates and wording did not change.

## Rules changed (`rules.sql`)
- `owner_update_time_entry`: copies the saved opportunity, links and files to the new version. The full save form still writes its own record, so a link or file the homeowner removes stays removed.
- `save_owner_card_work`: an edit that does not answer the opportunity again still belongs to it.
- `read_owner_work_history`: adds what was asked, notes and files from every version of the entry; uses the opportunity's name whenever one is known.
- New: `owner_entry_file_path` (the household and staff only) and three private helpers.
- Clocks, hours, limits, notices, alerts and who may edit are unchanged.

## Entries repaired (`repair.sql`)
23 connection records are added. No hours row, date, wording, answer, notice, email or chat message changes; the script stops if any does.
- 7 get back what an earlier version saved: Ramsey 2, RL Home Investor Group 2, Linder 1, Loutos 1, VP Housing 1.
- 16 of Rachel Ramsey's November entries are connected to the opportunity they answered. Four matches were "likely"; Emily approved all of them Dec 31. They are saved as `linked`, so editing one never changes the answer already on that opportunity.
- 3 more Linder entries need no repair: their files show through the new rule.

## Practice (Dec 31)
On a private copy of the five households' real rows: 26 of 26 checks ok, entries and minutes unchanged in every household (Ramsey 72 entries, 7,340 minutes), undo restored the exact rules and history, and a second apply worked. Tests: `src/lib/__tests__/homeowner-history-fix-sql.test.ts`.

## Undo
`undo.sql` removes only the 23 added records and restores the three exact earlier functions. It stops if a homeowner has edited a repaired entry since.
