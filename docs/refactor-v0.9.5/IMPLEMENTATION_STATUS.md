# v0.9.5 Experience, Insights & Connect — Slice 01

Slice 01 remains the historical integration record below. Slices 02 and 03 are included in production release `0.9.5-3c188ac`; see [Slice 02 evidence](SLICE_02_EVIDENCE.md) and [Slice 03 insights evidence](INSIGHTS.md). Slice 04 Connect and collections is deployed as `0.9.5-0763ea1`; see [CONNECT.md](CONNECT.md) and the [deployment log](../PRODUCTION_DEPLOYMENT.md). Remaining acceptance and owner sign-off gates are recorded separately.

## P0-FIN-REF follow-up

The structured PayBill reference work has been implemented and verified locally on the same feature branch after Slice 04. It is a development candidate only; production remains Slice 04, `0.9.5-0763ea1`, with no production payment configuration or tenant data changed. The local evidence is recorded in [the P0 implementation record](../COLLECTION_REFERENCE_SYSTEM.md), the [REF acceptance criteria](../ACCEPTANCE_TESTS.md#p0-structured-collection-reference-acceptance-ref-01-to-ref-26), and the [acceptance tracker](reference-pack/acceptance_tracker.csv). The delivery gate evidence is 72 unit/integration tests, 10 Microsoft Edge scenarios, the production build and compiled smoke checks. REF-26 has a remaining dedicated rendered-variable browser scenario; live account confirmation, tenant acceptance, and real KCB statement matching remain owner/release gates.

**Status:** integrated and locally verified at source commit `4e508d754c28810f0f731b28726ef1cd23e8e7ca` on `refactor/v0.9.5-experience`. This is a development candidate, not a production release.

**Date:** 4 December 2026 (Africa/Nairobi)

## Source and integration

- Original branch and baseline: `main`, `87b56877c04c655aa9e0ea1cc0a77b2289148fb4` (HOUZEY ERP v0.9.4).
- Integration branch: `refactor/v0.9.5-experience`, created in a separate worktree so the original checkout and its untracked supplied package remain untouched.
- Verified implementation commit: `4e508d754c28810f0f731b28726ef1cd23e8e7ca`.
- The guarded package preflight refused the original checkout because the package directory was itself untracked. The same source-anchor check and patch were run successfully in the clean worktree at the exact baseline. No source anchor was bypassed.
- The supplied package was integrated into the existing React, Vite, Node and SQLite application. No nested app/package archive is committed.

## Implemented

- Account/profile UI is now a desktop anchored popover and a mobile account sheet. Account settings remain separate dialogs and reuse existing authentication, session, password, push-subscription and sign-out handlers.
- The shared overlay lifecycle handles outside click, Escape, browser Back/Forward, route transitions, focus restoration, scroll behavior and confirmation before leaving a dirty password form.
- Operational views retain server-provided property scope. A single-property manager sees a read-only property context; the native selector remains for views with multiple permitted properties.
- Repair status filters use the existing segmented controls. Repair priority choices submit the backend-supported `normal` and `urgent` values.
- Reports > Arrears groups existing outstanding issued bills by due date and report snapshot. The amount/count control has accessible button semantics; selecting a bucket filters the corresponding scoped bill rows and toggling it again clears the filter.
- Added `rowsInDueBucket` and unit coverage proving that bucket rows reconcile to the bucket’s count and integer-minor-unit amount. No reminder or financial mutation is attached to chart selection.
- Added Playwright as an exact-version development dependency and five Edge end-to-end cases on the existing rehearsal flow. The suite creates a fresh in-memory SQLite database with fictional Acacia/Jacaranda fixtures; its generated sign-in passwords remain in process memory and are removed during teardown.
- Fixed the measured 8px horizontal overflow at 320px by compacting the top-bar controls at widths up to 360px. Scrollable data tables remain locally scrollable.

## Changed behavior and data boundaries

The existing issued-bill source, server-authoritative outstanding balances, report scope and `asOf` date remain the inputs for due-date grouping. Currency calculations use integer minor units. No database migrations, server API changes, accounting-engine changes, new provider behavior or production data access were introduced. Both KCB channels, existing tenant/payment workflows, push delivery and existing message records are untouched.

The repeated inspection notices and rent reminders shown in the supplied screenshots were deliberate owner tests. They are not treated as a duplicate-delivery defect, and legitimate existing notices and delivery records remain intact.

## Verification evidence

Environment: Windows, Node.js 26.5.0, npm 11.17.0, Microsoft Edge, isolated local rehearsal.

| Check | Result | Evidence |
| --- | --- | --- |
| Baseline `npm run verify` at source commit | 49 tests passed, production build passed, compiled smoke passed | Baseline run recorded before patch |
| Integrated `npm run verify` | 59 tests passed, production build passed, compiled smoke passed | Verified against implementation commit `4e508d754c28810f0f731b28726ef1cd23e8e7ca` |
| `npm run test:e2e` | 5 browser scenarios passed in Microsoft Edge | `tests/e2e/slice01.spec.mjs` and screenshots below |
| `npm audit --audit-level=low` | 0 vulnerabilities | Dependency audit on this branch |
| Database/schema | No application schema changes | Source diff; isolated `:memory:` rehearsal |

The end-to-end cases cover desktop overlay position/outside click/Escape/Back/Forward; mobile account sheet and unsaved password dismissal; due-bucket filtering against the matching arrears row; one-property context and persisted repair creation with urgent priority; and page overflow at 320, 360, 390, 412, 768, 1024 and 1440 CSS pixels. The source-level unit tests cover date-only validation, leap dates, urgency boundaries, settled/stale/unknown values, time progress, verified-payment progress, report grouping and drill-down amount/count reconciliation.

### Browser screenshots

- [Desktop account popover](evidence/desktop-account-overlay.png)
- [Mobile account sheet](evidence/mobile-account-sheet.png)
- [Due-date chart and filtered arrears row](evidence/due-date-drilldown.png)
- [Scoped repair request and saved urgent repair](evidence/scoped-repair-request.png)
- [320px mobile workspace](evidence/mobile-320-dashboard.png)

These captures are from fictional local rehearsal records. The due-date image shows the one KSh 8,000 outstanding bill in the 8–30 day bucket and the same bill in the filtered table.

## Acceptance status and limits

The linked CSV marks only the requirements exercised by these tests as Pass or Partial and leaves the remaining rows Not run. Partial means that at least one listed scenario passed but the full criterion still needs validation. Browser evidence does not replace multi-role integration, accessibility review, mobile-device testing or production acceptance.

Not covered: physical Android/iOS devices, Safari, screen-reader/200% zoom/reduced-motion evaluation, production owner/tenant participation, multi-property switching in a live workspace, full account copy/logout/session revocation flows, live push opt-in/delivery, KCB, SMS, printers, tenant-facing countdowns, broadcast campaigns, automated reminders or later roadmap charts. The local rehearsal does not touch the normal `.houzey-local` database or any server deployment.

## Roadmap

Slice 01 completes the local account-shell and first due-date-insight integration. The supplied reference pack remains the roadmap for E02–E11: shared controls, tenant experience, tenant countdowns, broader visual analytics, multi-tenant communications, notification centre, safeguarded reminder policies, owner/caretaker experiences and production/device acceptance. E02 shared controls is the next reviewable development slice. No later epic is claimed complete here.

## Rollback and release boundary

For local review, switch the original checkout back to `main` or stop using this worktree. To remove the candidate from a clone, switch to `main` and delete the dedicated development branch after review. No migration, ledger correction or persistent-data rollback is needed. This branch is not merged or deployed; any merge, VPS release or live activation requires its own release review.
