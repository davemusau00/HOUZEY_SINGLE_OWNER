# v0.9.5 Experience, Insights & Connect — Slice 01

## Current status - tenant interface and notice inbox

## Slice 05 status - release hardening (6 December 2026)

The active production release is `0.9.5-a267cf0`; see the [release handoff](../RELEASE_CANDIDATE.md) and [deployment evidence](../PRODUCTION_DEPLOYMENT.md). Slice 05 is not complete. The acceptance tracker has 68 Pass, 33 Partial and 14 Not run rows. The same-property tenant-context finance-preservation scenario is Partial: it compares scoped finance projections and property revision across a context switch but does not directly read the immutable audit store or cover every interface refactor.

### Hosted browser and release verification - 6 December 2026

Commit `f7b023935b783b5de70fdb812b71767ec2a2b1ca` passed [GitHub Actions run 47662711520](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/actions/runs/47662711520): `npm ci`, `npm run verify` (74 tests, production and Worker builds, compiled smoke), all 13 Playwright scenarios in Chromium, Edge, Firefox and WebKit, and `npm audit --audit-level=low` (zero vulnerabilities). The browser suite now verifies recipient-specific PayBill variables in a preview and keeps campaign confirmation unsent. This is branch verification; the active live artifact remains `0.9.5-a267cf0`.

The checked-in release guides and acceptance matrix were reconciled after that run. Real mobile devices, real Safari and assistive-technology checks, authenticated customer walkthroughs, live bank/SMS connections, hardware printing and two real monthly closes remain open external acceptance.

The pre-release snapshot was restored in isolation and matched production across 22 non-ephemeral application tables, including access-control records. Schema is 9 and no migration was added for this release. Real-device, assistive-technology, authenticated customer, live bank/SMS, printer and two-real-close acceptance remains external. Privileged MFA is explicitly deferred by the product owner for the current manual-first scope and is not represented as implemented.

### Searchable tenant context switching - deployed (6 December 2026)

The tenant portal now offers a search field when an account has multiple authorised property or tenancy contexts. Search checks the existing grant-backed property, unit and role labels. The native context selector keeps the active membership selected while filtering, reports when no other match exists, and clears the search after a context switch. The selector is width-constrained to prevent mobile overflow. The rehearsal fixture now gives one sample tenant two separate tenancies in the same property so the browser suite verifies same-property switching and isolated notice lists.

Clean-install verification on the release-candidate worktree based on `9b87845`, including the tenant guide update recorded here: `npm ci` completed, `npm run verify` passed all 74 tests plus the production build and compiled smoke, `npx playwright test` passed all 11 Edge scenarios, and `npm audit --audit-level=low` found zero vulnerabilities. The build retains the existing approximately 586 kB main JavaScript chunk warning. `TEN-UX-15` is now Pass; its evidence is in the [acceptance tracker](reference-pack/acceptance_tracker.csv). The structured-reference test now selects the first bill period whose due date is on or after the effective migration date.

No API, database schema, ledger, or provider behavior changed. Release `0.9.5-a267cf0` is active in production; no rehearsal seed was run against the live database. Live tenant/device and provider acceptance remain open.

### P0 tenant-interface correction evidence (5 December 2026; status before the 6 December browser addition)

The correction is implemented on this branch at `bd6217c`, with exact Help-record route assertions in `b87ae07`; the full-suite timeout adjustment is in `a016760`. The tenant browser checks now verify the unread badge before reading and after full reload, global notification-to-notice routing, account-menu language selection and persistence, notice card fields, one page heading, and split/single reader layouts at the specified widths. Payment enquiry, repair and bill dispute submissions each reopen their matching scoped record. The reader heading has a visible green keyboard-focus outline. Captures at 390px and 1440px were refreshed from the passing Edge rehearsal.

Verification on candidate `a016760`: `npm run verify` passed 74 tests, production client/Worker build and compiled smoke; `npx playwright test` passed all 11 Microsoft Edge scenarios, including the exact Help-record route assertions. The build continues to report the existing 585 kB JavaScript chunk warning. `TEN-UX-15` remains Partial because a same-property, multiple-tenancy switch has API coverage but no dedicated browser scenario. Screen-reader, physical Android/iOS, live tenant and provider acceptance remain open. See the [P0 acceptance criteria](../ACCEPTANCE_TESTS.md#p0-tenant-interface-correction-ten-ux-01-to-ten-ux-18) and [scenario tracker](reference-pack/acceptance_tracker.csv).

Release `0.9.5-a267cf0` on `refactor/v0.9.5-experience` extends the tenant portal with searchable switching among authorized property and tenancy contexts, including multiple tenancies in one property. It also includes the scoped notice inbox and responsive reader, notice filters, per-account read markers and language preference, mobile tenant tabs, and direct Help follow-up for payment claims, repair requests and disputes. Tenant-only workspaces no longer show staff navigation. The updated tenant Help content distinguishes interface language from the language used to write a notice.

The notice read state is stored server-side per account and tenancy. Delivery timestamps derive from a successful delivery event. Historical delivery rows keep distinct identities, even when title and body match. No database migration was added. These interface changes are deployed in production release `0.9.5-a267cf0`.

Production is on active code release `0.9.5-a267cf0`. The owner-authorized Jacaranda Court seed is described in the [production state record](../PRODUCTION_DEPLOYMENT.md). Its payments are reconciled only against fabricated statement evidence, and its meter readings await physical review; they are not live transaction evidence or tenant acceptance.

The implementation and browser evidence below are historical Slice 01 evidence. Current tenant-interface verification on 5 December 2026 passed `npm run verify` (74 tests, production client/Worker build and compiled smoke) and `npm run test:e2e` (11 Microsoft Edge scenarios). The deployed bundle still emits the existing-size warning for a 585 kB JavaScript chunk.

The browser scenarios cover tenant mobile notices and payment/repair/dispute flows, desktop split-reader behavior, unavailable notice targets, property context, responsive widths and reviewed PayBill settings. Captured current screens: [mobile tenant inbox](evidence/tenant-notices-mobile-inbox.png), [desktop split reader](evidence/tenant-notices-desktop-split-reader.png), and [mobile rent navigation](evidence/tenant-rent-mobile-navigation.png). Earlier Slice 01 captures and scope remain below. Screen-reader testing, real Android/iOS delivery, live SMS/KCB and tenant acceptance remain open.

Slice 01 remains the historical integration record below. Slices 02–04 are included in the active production release `0.9.5-a267cf0`; see [Slice 02 evidence](SLICE_02_EVIDENCE.md), [Slice 03 insights evidence](INSIGHTS.md), [CONNECT.md](CONNECT.md) and the [deployment log](../PRODUCTION_DEPLOYMENT.md). Slice 05 release hardening remains in progress, with exact evidence and external acceptance limits in [release validation](../RELEASE_VALIDATION.md) and the tracker.

## P0-FIN-REF follow-up

The structured PayBill reference work has been implemented and verified locally on the same feature branch after Slice 04; it and the tenant interface are included in production release `0.9.5-a267cf0`. Production still has no actual bank-confirmed destination or tenant mapping for Jacaranda Court. The local evidence is recorded in [the P0 implementation record](../COLLECTION_REFERENCE_SYSTEM.md), the [REF acceptance criteria](../ACCEPTANCE_TESTS.md#p0-structured-collection-reference-acceptance-ref-01-to-ref-26), and the [acceptance tracker](reference-pack/acceptance_tracker.csv). REF-26 now has a passing rendered-variable browser preview; live account confirmation, tenant acceptance, and real KCB statement matching remain owner/release gates.

**Status:** this historical Slice 01 implementation was locally verified at source commit `4e508d754c28810f0f731b28726ef1cd23e8e7ca` on `refactor/v0.9.5-experience`. The structured-reference code and tenant-interface refactor are included in production release `0.9.5-a267cf0`; remaining scenarios and actual tenant/provider acceptance gates are listed above.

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

Slices 02–04 are integrated and the `0.9.5-a267cf0` tenant-context update is live. Slice 05 is the current reviewable work: release verification, security and privacy checks, performance evidence, cross-browser/accessibility coverage, documentation reconciliation and remaining device/provider gates. Physical-device and live-customer checks stay open until they are performed by the owner or nominated users.

## Rollback and release boundary

For a production rollback of the active code, atomically point `/opt/houzey/current` to `/opt/houzey/releases/0.9.5-a19789a` and restart only `houzey.service`; do not restore the database. No migration or ledger correction is required for `0.9.5-a267cf0`. For local review, keep the original checkout on `main` and use the dedicated worktree. Changes made after the live source commit require their own verification, package and release decision.
