# ao-ownerrez-portal-card (staged, not applied)

Adds Active Owner card A73 "Learn the OwnerRez Owner Portal" to the card library (released) and opens it on day one on every current Active Owner plan, with no owner notices or emails (release batch flag on, same as ao-owner-managed-services). Future Active Owners get it from the library like every released card.

Also adds checklist progress storage so owners can tick items, leave and come back:
- table ao_card_progress (no direct access; RLS on, all grants revoked)
- ao_card_progress_save: the homeowner on that home only, while the card is open and unfinished; keeps only true/false ticks for the card's own checklist keys
- ao_card_progress_get: the homeowner, or staff read-only (Preview as homeowner)

No suggested hours are stored (est_hours empty) because owner screens never show suggested hours.

Per-home effect (live read, Dec 11): each of the nine plans gains one card.
| Home | Cards now | After |
|---|---|---|
| 1399 Foxtail Ln. | 67 | 68 |
| 1464 Buckland Ct. | 70 | 71 |
| 3361 E 153rd St S | 70 | 71 |
| 3400 N Fern Avenue | 70 | 71 |
| 3915 W 104th St. S. | 67 | 68 |
| 624 Daniel Court | 70 | 71 |
| 8602 E. Galveston St. | 70 | 71 |
| 9211 Fitzgerald Dr. | 67 | 68 |
| DEMO Willow Creek Cottage | 66 | 67 |

Files: preflight.sql (read-only checks), apply.sql (refuses to run twice), undo.sql (retires A73, removes untouched rows; keeps answered rows and the additive progress table), practice.ts (`bun docs/pending/ao-ownerrez-portal-card/practice.ts`).

Apply only on: **Approved: apply ao-ownerrez-portal-card**
