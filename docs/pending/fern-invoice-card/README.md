# fern-invoice-card

SUPERSEDED Dec 1, 2026. Do not apply. The approved title edit was refused by the live wording guard, and Emily replaced it with the catalog-card reuse and cleanup package `owner-card-unlock-fern`.

One homeowner card on 3400 N Fern Ave W ("Share the first onboarding invoice with the Active Owner").
- 01-apply.sql: title becomes "Review your onboarding invoice" and the card links to its onboarding step, so both shared invoice PDFs show.
- 00-preflight.sql: must return exactly one row with the old values.
- 99-undo.sql: restores the old title and the empty link.
Note: the code fix already shows the two PDFs from the send record once published; this only cleans the title and the direct link.
Apply only on "Approved: apply fern-invoice-card".
