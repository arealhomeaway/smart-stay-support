# ao-owner-managed-services (staged, not applied)

Revised Dec 11 with Emily's answers. Adds six Active Owner cards, open on day one, to the library and every current Active Owner plan:
A67 backup vendor list with local deals (one card, one time); A68 extra pest coverage beyond ARHA's quarterly service; A69 seasonal lawn treatment (ARHA keeps mowing and weeding); A70 quarterly HVAC maintenance (A68 to A70 repeat per visit, closed by "I stopped this service" or staff); A71 Upgrade your garden (measure beds, zone, plant research, mature size and spacing, layout, materials, budget; open any time of year); A72 guest welcome gift.
Also rewords P05 and N13: "ARHA already handles mowing, weeding and quarterly pest control, so research only other services or extra coverage." Onboarding pest and lawn staff steps stay (ARHA still does them).

Per home effect (Dec 11 live counts): Buckland 64→70, Daniel Court 64→70, E 153rd 64→70, N Fern 64→70, Galveston 64→70, Foxtail 61→67, Fitzgerald 61→67, W 104th 61→67; Willow Creek demo 60→66.

Practice (practice.ts, PGlite): passed. Six cards released, P05/N13 reworded, 54 plan rows with the release batch flag on (no owner notices), repeat lists updated in all three functions, second run refused, undo removes untouched rows, retires cards and restores P05 text exactly. Limits: canonical ao_add_plan_card and the three functions were stand-ins; live definitions confirmed to contain the replaced list.
Apply only on: Approved: apply ao-owner-managed-services
Undo: undo.sql.
