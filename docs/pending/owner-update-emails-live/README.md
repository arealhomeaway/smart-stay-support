# owner-update-emails-live
Emily chose "Go live now" (Dec 9). Staged only. Apply only on "Approved: apply owner-update-emails-live".

What it does: removes owner_update_test_inbox, so homeowner closing updates (Closing +7/14/21, 9 AM home time)
go to the homeowners instead of [RESOLVE TEST] copies to the Admin inbox. Active Owner homes get a portal post plus email;
others get email. The Project Manager still gets the preview the business day before with Edit and Hold.

Not changed: past updates already marked test_sent are never resent; missed dates are never sent late;
ticket update emails, Breezeway, OwnerRez, switches and schedules are untouched.

Preflight Dec 9 (read only): test inbox set to Admin; staff fallback inbox already removed; 15 scheduled updates, all with owner email and a Project Manager.
First real sends if applied today: 3400 N Fern Avenue update 3 on Dec 11 (PM preview Dec 10), 3361 E 153rd St S Dec 14,
2601 W 65th St S Dec 15, 6302 Meadow Path Way and 8738 Comstock Ct. Dec 18, 6203 E. 131st Pl. S. Jan 6.

Undo: undo.sql restores the exact prior value.
