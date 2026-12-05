# HOUZEY ERP v0.8 release validation

The v0.7 baseline was `1f404a4caf5e2dc1ceb668c42169778ffbbec211`. The release uses the existing app, runtime and database lineage. This record describes tests with fictional data. The full launch contract is in [Acceptance tests](ACCEPTANCE_TESTS.md).

## Verification record

| Check | Evidence exercised |
| --- | --- |
| Automated suite and compiled app | `npm run verify` on Node.js 24.22.3 ran 41 automated cases, built the client and Worker, and passed the compiled application smoke checks for health, identity, register and route compatibility. |
| Existing records | The v1 SQLite fixture migrates forward and retains learning and book state. Published agency reports, expenses, prior payment corrections and June-to-July rollover fixtures still pass. |
| Opening and same-day finance | The integration scenario approves a sourced opening separately, posts receipts from two accounts, holds suspense, then allocates the remainder without changing the original receipts. Both receiving balances reconcile at close. Tenant alerts, print copy records and receipt balances survive restart. |
| Duplicate and review handling | Tests reject overlapping statement evidence, duplicate credits across accounts, stale or repeated revisions, self-approval, invalid custody balances and unauthorised reads. Book and operations changes remain idempotent. |
| Billing and correction | Separate review, day-prorated split occupancies, verified preceding-month metered consumption, protected amounts, partial reversal from a later book and audited charge adjustments are exercised. The earlier close digest remains stable. |
| Reports and tenant documents | Tested open-period due and collected figures, working vs verified balances, property and owner filtering, aged source bills, day-close ties, receipt scope and correction references. |
| Signed-in tenant workflows | Scoped alerts, multi-account claim evidence, individual bill disputes, current-balance reminder checks, one reminder per bill per Nairobi day and read markers. |
| Access and file scope | Tested wrong-account and expired invitations, single-use activation, revocation and discarded links. Repair photo and expense evidence tests exercise format, deduplication, tenancy separation, download headers and revoked grants. |
| Local recovery | Encrypted recovery validates committed WAL data, rejects the wrong passphrase and existing destination, and restores readable rows in a fresh database file. |
| Browser rehearsal | Created a property, unit, tenancy and first book in the browser. Issued KSh 10,000, staged and verified KSh 4,000, saw KSh 6,000 outstanding before close, and compared receipt number, amount, dates and Copy across the rendered A4 and 80 mm layouts. Viewed the report with matching values. |
| Packaged app | The ZIP contains source, compiled application, forward migrations, launchers, help, fixtures and tests. The extracted archive is checked for integrity and booted with an isolated database. |

Test entry points are `tests/finance.test.mjs`, `tests/operations.test.mjs`, `tests/backup.test.mjs`, the remaining `tests/*.test.mjs` and `scripts/smoke.mjs`. Run `npm run rehearse` for disposable Acacia Court and Jacaranda Court on nine loopback identities.

## Customer and provider acceptance still open

| Gate | Current release | Acceptance evidence needed |
| --- | --- | --- |
| KCB and other payment automation | Both PayBills and account statements work with the manual verifier. | Bank-approved credentials, callback validation and live verification for each real destination. Confirm cross-owner settlement rules with Finance. |
| SMS, scheduled reminder delivery and push | Manual in-app dispatch, bill and payment alerts, and dispute suppression work inside the portal. | Approved sender and provider contract, authenticated delivery callbacks, retry and opt-in delivery tests. Rehearse the notification rules with the tenant support team. |
| Tenant or staff onboarding at the customer | Property invitation handling, role scope and revocation are tested locally. | Authorised production audience, MFA and account recovery from the customer’s identity environment. |
| Arrears follow-up | Outstanding charges, ageing, bill disputes, reminders and adjustments are available. | Promise-to-pay workflow, field visit evidence by tenancy and client-defined collections escalation remain additional product work. |
| Physical printing and field devices | Browser rendering and document audit are verified. The PWA offers an offline fallback and caretaker drafts. | Test actual thermal hardware and Android installation, cold-start behavior, reconnect and draft conflicts on nominated devices. |
| Attachments and recovery policy | Scoped photos and supplier files, and a tested local encrypted snapshot. | Hosted snapshot recovery drill, data retention, storage quotas and any customer-required evidence scanning. |
| Client cutover and live operations | Manual rehearsal and SQLite/Worker checks use fixtures. | Signed opening register, real statement reconciliation, controlled cutover, and two independently completed monthly closes. |

Use the [handoff runbook](FINANCE_RELEASE.md#deployment-and-recovery) to reproduce the checks and record supporting evidence. Keep client banking files, identity lists and archive keys outside the distributed source and rehearsal fixtures.

## P0-FIN-REF validation - 4 December 2026

The structured collection-reference candidate on `refactor/v0.9.5-experience` passed `npm run verify` (73 unit/integration tests, production client and Worker build, compiled smoke) and `npm run test:e2e` (10 Microsoft Edge scenarios against an in-memory fictional rehearsal). It introduces no SQL migration. REF-26 remains Partial: each new Connect-rendered variable lacks a dedicated browser assertion. Actual KCB account onboarding and statements, owner confirmation of live instructions, real tenant acceptance, and device acceptance remain unverified.

The structured-reference code is included in active production release `0.9.5-a19789a`; no actual PayBill destination or tenant mapping was configured. Production seeding and current evidence are in [the production state record](PRODUCTION_DEPLOYMENT.md). This does not make the local browser scenarios live bank acceptance. Browser evidence is [settings preview](refactor-v0.9.5/evidence/structured-reference-settings.png) and [mobile tenant copy actions](refactor-v0.9.5/evidence/tenant-payment-copy-mobile.png). See [P0-FIN-REF implementation details](COLLECTION_REFERENCE_SYSTEM.md) and the [REF acceptance matrix](ACCEPTANCE_TESTS.md#p0-structured-collection-reference-acceptance-ref-01-to-ref-26).

## Current deployed tenant interface refactor - 5 December 2026

The tenant notice inbox, mobile navigation and Help follow-up changes from `a19789a` are deployed in release `0.9.5-a19789a`. They passed `npm run verify` (74 unit/integration tests, production client and Worker builds, compiled smoke checks) and `npm run test:e2e` (11 Microsoft Edge scenarios on an isolated in-memory rehearsal). The deployed release also passed compiled smoke on server Node.js 24.23.0. The acceptance tracker records partial cases and remaining device, accessibility and reload evidence. No authenticated tenant account was added for Jacaranda Court, so live tenant sign-in acceptance remains open. The owner-authorized portfolio seed and verified restore are recorded in [production state](PRODUCTION_DEPLOYMENT.md).
