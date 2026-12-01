# exhibit-d (Help ticket #45)

Apply only after `Approved: apply exhibit-d`.

- `onboarding_projects.exhibit_d_option` ('1','2','3') with who and when.
- `set_exhibit_d_option(property, option)`: Project Team, Director of Onboarding or Admin. Logs a project event. Option 3 voids every open, unfinished step marked **Utility setup step** in Edit steps, with the reason "Owner manages and pays all utilities (Option 3 on Exhibit D)", one audit line each. Steps marked **Utility matrix step** are never voided.
- Guard: a step marked **Exhibit D choice** cannot be completed on any path until the option is saved.
- Nothing changes for any home until a Director marks the steps in Edit steps and someone saves a choice.

Undo: `apply.undo.sql` (voided steps stay voided; history is kept).

Applied Dec 1 2026 as migration 0392 after checksum and preflight checks. Read back: 3 columns, 3 functions, 1 trigger, 0 homes with a choice.
