# Duplicate Direct Booking and older-item review

Checked Dec 9, 2026: current code and the shared live database. No application changes, live data writes, sends, schedule changes, or publishing. Published browser behavior was not separately checked.

## Michelle Anton: why two requests appeared

Both requests are still new and unowned:

| Request | Created UTC | Source email received UTC |
| --- | --- | --- |
| 3b674c0b-1352-427a-b813-f518f915cb2f | Dec 9 17:25:07.107105 | Dec 4 23:48:57 |
| ac675829-9dc4-4034-9f5f-a3acc66dd125 | Dec 9 17:25:07.131521 | Dec 8 22:24:26 |

These are different messages, not the same email imported twice. The original subject is “Need 3 or 4 bedroom for 1/04-60 days-Oklahoma City, OK”; the later message is a reply. Both have the same Outlook conversation fingerprint, `c35ab8b4065011c1fc4f9c022f9abffc`.

The mailbox claims began at 17:25:06.949001 and 17:25:07.025886. Both attempts were underway before either request existed. `claimMessage` protects each message's own identifiers, not the conversation. `conversationRecord` looks only at settled created/linked/closed events with a saved record ID, so the two pending attempts could not see one another. `createLeadFromEmail` then inserts each request directly. Live indexes confirm message-level uniqueness and only a nonunique conversation index; leads have no conversation uniqueness guard.

Three later replies in that conversation linked to the existing second request. This confirms ordinary sequential thread linking works; the gap is concurrent creation within one thread. The evidence establishes overlapping intake attempts, but does not establish whether they came from separate webhook deliveries or a webhook overlapping a scheduled sweep.

**What a fix takes:** one atomic, durable reservation for the mailbox conversation before creating its canonical request, with retry/crash handling and concurrency tests. A local in-memory lock or hiding a duplicate in the table would not fix concurrent published workers. Preserve all source messages and history. Any merge/archive of Michelle's two real records needs a separately reviewed, approved data correction. Neither request was changed here.

## Decisions and status

| Item | Status | Result |
| --- | --- | --- |
| Michelle duplicate investigation | Built as written | Root cause confirmed from live timestamps, shared conversation and code/index behavior; prevention and record repair not performed. |
| Drop on-time credit button | Built as written | Current Oversight contains no on-time-credit button. Removed the future roadmap commitment; existing automatic evidence capture is unchanged. |
| Drop old ops-simplification package | Built as written | Marked withdrawn, not deleted. Later Operations rebuild remains the current direction; remaining spec checks are not silently marked complete. |
| Drop auto-enroll only if later work covers it | Not built | Condition fails: live automatic wrapper and setup-items table are absent; no function sets the automatic actor context. Keep the item pending. |
| Hold 5253 Trace deletion | Built as written | Explicit hold replaces the roadmap's automatic deletion instruction. No home deleted. |

## Why auto-enroll cannot be dropped as already done

The live `active_owner_enrollment_step` still requires Admin or Director of Onboarding authority, a valid email and a closing date. Later one-step work supplies the manual canonical enrollment path, but does not implement the all-role/missing-details automatic alternative.

Current code still calls `active_owner_auto_enrollment_step` through `systemActor` for automatic setup that cannot use the caller's own authority. That function is absent. The scheduled safety-net code probes `active_owner_setup_items` and returns `notReady` when it is absent; that table is absent too. Existing enrolled homes and the year-round card work do not prove enrollment of future homes works across every approved path.

No enrollment attempted, home reclassified, account created, or automation turned on during this review. The pending package needs renewed review and isolated rehearsal against today's canonical functions before any approval/application, not blind application of the November version.

## Existing files changed

- `roadmap.md`: previously kept the old package and credit proposal open and implied deleting 5253 Trace after the fix; now withdraws the first two, retains the verified enrollment gap and explicitly holds the deletion.
- `docs/pending/ops-simplification/README.md`: previously showed historical approval without current withdrawal; now clearly blocks future application while retaining the historical package.

Verification: documentation-only changes; no runtime tests, typecheck or manual build required. Code and live read-only evidence checked as described above.