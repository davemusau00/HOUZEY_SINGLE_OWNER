# Refactor slice 01 | Experience and Insights

Status: implemented and locally verified on the dedicated `refactor/v0.9.5-experience` branch. The source base is `87b56877c04c655aa9e0ea1cc0a77b2289148fb4` (`main`, v0.9.4). Current evidence and remaining scope are in [the v0.9.5 implementation status](refactor-v0.9.5/IMPLEMENTATION_STATUS.md).

## Integrated behaviour

- Replaced the in-flow account card with one shell overlay lifecycle: anchored desktop account menu, mobile account sheet, separate account settings dialogs, browser Back/Forward ownership, outside click, Escape, focus/scroll handling, and unsaved password-change confirmation. Existing authentication, password, session, push and sign-out handlers are reused.
- Preserved a visible, non-interactive property context when an operational user has one property; multi-property controls remain available where the server grants them.
- Kept repair filter and priority values compatible with the server (`normal` and `urgent`); repair priority uses labelled radio controls.
- Integrated date-only due intelligence using outstanding issued bill balances and the reporting `asOf` snapshot. Reports > Arrears has accessible amount/count bucket buttons. Selecting a bucket filters the same scoped bill rows and selecting it again clears the filter. The report is informational and does not send reminders or change balances.
- Added due-bucket drill-down through `rowsInDueBucket`, plus a regression test that reconciles selected row count and minor-unit amount with the selected bucket.
- Added Playwright as an exact-version development dependency, isolated phone-auth rehearsal setup, and five Edge workflows. Generated browser screenshots are documented under `docs/refactor-v0.9.5/evidence/`.

## Constraints and deviations

- No database migrations, server API changes, finance-engine changes or production-data access were introduced.
- Added the selected due-chart drill-down and responsive header adjustment at widths up to 360px. The latter fixes measured horizontal overflow at 320px.
- Playwright uses the existing phone rehearsal with in-memory SQLite and fictional Acacia/Jacaranda records. Browser coverage is local Edge on Windows; Android, Safari, screen readers, live push enrollment, KCB, printing hardware and tenant acceptance remain unverified.
- The supplied package's broad multi-epic roadmap is preserved in `docs/refactor-v0.9.5/reference-pack/`. Slices 02–04 were integrated in later commits; see the current [implementation status](refactor-v0.9.5/IMPLEMENTATION_STATUS.md). Slice 05 hardening and external acceptance are tracked separately.

## Verification

At baseline, `npm run verify` passed 49 tests, build and compiled smoke checks. After integration, `npm run verify` passed 59 tests, build and compiled smoke checks. `npm run test:e2e` passed five browser workflows. Dependency audit reported zero vulnerabilities. See [implementation status and acceptance evidence](refactor-v0.9.5/IMPLEMENTATION_STATUS.md) for commands, environment and limitations.

## Rollback

For local review, switch back to `main` or remove the dedicated worktree/branch. No schema or persistent-data rollback is required. Do not merge or deploy this branch without separate review and release approval.
