# ao-owner-managed-services (staged, not applied)

Adds six Active Owner cards, open on day one, to the library and to every current Active Owner plan:
A67 backup vendor list with local deals; A68 quarterly pest control; A69 quarterly lawn fertilization and weed control; A70 quarterly HVAC maintenance (A68 to A70 repeat per visit, closed by "I stopped this service" or staff); A71 spring garden design; A72 guest welcome gift.

Per home effect (Dec 10 live counts): Buckland 64→70, Foxtail 61→67, N Fern 64→70, E 153rd 64→70, Fitzgerald 61→67, Galveston 64→70; Willow Creek demo 60→66. Future programs get them from the library.

Safety: release batch flag on, so no owner notices or emails. P05, N13 and onboarding pest/lawn staff steps are unchanged pending Emily's decision.
Before apply: run preflight.sql, isolated practice against captured function definitions, verify CHECKSUMS.sha256.
Apply only on: Approved: apply ao-owner-managed-services
Undo: undo.sql (retires cards, removes untouched plan rows, keeps owner answers).
