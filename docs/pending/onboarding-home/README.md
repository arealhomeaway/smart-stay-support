# onboarding-home (Help Tickets #53, #64)

Applied Dec 2, 2026 as migration 0396 after approval; read back: 12 columns, save updated, no values changed.

## What changes
- Twelve nullable Budget & Invoices figures on each onboarding project: DFY furnishing estimate, DFY make ready estimate, Onboarding budget link, Estimated margin, Total furnishing, Total repair estimate, Signed Houzz estimate link, Change on furnishing, First, Second and Third invoice amounts, Final repair cost. Invoice status already exists.
- The existing save (`save_onboarding_project_details`) accepts them with amount and web-link checks, under the same update rule, one history line per changed field.
- No existing value changes. Every home starts blank.

## Files
- `00-preflight.sql`, `01-apply.sql`, `99-undo.sql` (restores the earlier save; columns stay, marked retired), `CHECKSUMS`.

## Practice
`src/lib/__tests__/onboarding-home-budget-sql.test.ts` runs preflight, apply, a save, and undo on an isolated PGlite copy.
