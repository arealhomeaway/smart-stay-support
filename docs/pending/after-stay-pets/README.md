# after-stay-pets (help ticket #83)
Adds nullable `arrival_reservations.pet_hint`, stored by the existing OwnerRez booking sync.
The After-stay blocks list counts pets when the pet count is above 0 or pet_hint is true.
Until applied the app sends the hint, the database ignores it, and the list uses pet count only.
Order: preflight.sql, 01 + practice.sql in a rolled-back transaction, then 01_after_stay_pets.sql. Undo: undo.sql.
Apply only on `Approved: apply after-stay-pets`.
