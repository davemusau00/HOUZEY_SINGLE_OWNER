# HOUZEY ERP release validation

Current production release and exact artifact details are maintained in the [release handoff](RELEASE_CANDIDATE.md) and [production deployment log](PRODUCTION_DEPLOYMENT.md).

## Current release evidence - 0.9.5-a267cf0

The release candidate built from `a267cf0a8573f9d99693602a63616a249df103ec` passed `npm run verify` (74 tests, production build and compiled smoke), `npx playwright test` (11 Microsoft Edge scenarios) and `npm audit --audit-level=low` (0 vulnerabilities). It adds searchable switching among authorized tenant property and tenancy contexts. It adds no database migration.

The packaged candidate booted against an isolated restore at loopback port 4191. Health, readiness, auth status, app shell, JS/CSS, manifest, service worker and offline page returned 200; the JS/CSS hashes matched the local build. Public HTTPS probes returned 200 with TLS verification result 0; HTTP redirects with 308. Production SQLite remained schema 9, passed `quick_check` and foreign-key checks, and its non-ephemeral application table digests matched the restored pre-release copy across 22 tables. Nginx configuration and existing neighboring stacks were not changed.

The authenticated production owner and tenant flows, real mobile devices, screen readers, live KCB and SMS providers, printer hardware, approved actual opening balances and two real monthly closes were not tested. See the [release handoff](RELEASE_CANDIDATE.md) for the complete boundary and rollback steps.

## Historical v0.8 verification record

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
| Tenant or staff onboarding at the customer | Property invitation handling, role scope and revocation are tested locally. | Customer-approved production audience and account recovery from the customer's identity environment. Privileged MFA is deferred for this manual-first release by owner decision and is not a deployment blocker. |
| Arrears follow-up | Outstanding charges, ageing, bill disputes, reviewed reminders, promises and contact history are available. | Confirm the customer's escalation policy and verify follow-ups with assigned operators; automated SMS remains unavailable. |
| Physical printing and field devices | Browser rendering and document audit are verified. The PWA offers an offline fallback and caretaker drafts. | Test actual thermal hardware and Android installation, cold-start behavior, reconnect and draft conflicts on nominated devices. |
| Attachments and recovery policy | Scoped photos and supplier files, and a tested local encrypted snapshot. | Hosted snapshot recovery drill, data retention, storage quotas and any customer-required evidence scanning. |
| Client cutover and live operations | Manual rehearsal and SQLite/Worker checks use fixtures. | Signed opening register, real statement reconciliation, controlled cutover, and two independently completed monthly closes. |

Use the [handoff runbook](FINANCE_RELEASE.md#deployment-and-recovery) to reproduce the checks and record supporting evidence. Keep client banking files, identity lists and archive keys outside the distributed source and rehearsal fixtures.

## P0-FIN-REF validation - 4 December 2026

At the original structured collection-reference checkpoint on 4 December, the candidate passed `npm run verify` (73 unit/integration tests, production client and Worker build, compiled smoke) and `npm run test:e2e` (10 Microsoft Edge scenarios against an in-memory fictional rehearsal). It introduced no SQL migration. REF-26 was Partial then; the 6 December browser and server verification below closes its rendered-variable scenario. Actual KCB account onboarding and statements, owner confirmation of live instructions, real tenant acceptance, and device acceptance remain unverified.

The structured-reference code is included in active production release `0.9.5-a267cf0`; no actual PayBill destination or tenant mapping is configured. Production seeding and current evidence are in [the production state record](PRODUCTION_DEPLOYMENT.md). This does not make local browser scenarios live bank acceptance. Browser evidence is [settings preview](refactor-v0.9.5/evidence/structured-reference-settings.png) and [mobile tenant copy actions](refactor-v0.9.5/evidence/tenant-payment-copy-mobile.png). See [P0-FIN-REF implementation details](COLLECTION_REFERENCE_SYSTEM.md) and the [REF acceptance matrix](ACCEPTANCE_TESTS.md#p0-structured-collection-reference-acceptance-ref-01-to-ref-26).

## Current deployed tenant interface refactor - 5 December 2026

The tenant notice inbox, mobile navigation, Help follow-up and authorized context search are deployed in release `0.9.5-a267cf0`. The release passed `npm run verify` (74 tests), `npx playwright test` (11 Microsoft Edge scenarios before the additional Slice 05 finance-preservation case) and `npm audit --audit-level=low` (0 vulnerabilities). No authenticated tenant account was added for Jacaranda Court, so live tenant sign-in acceptance remains open. The owner-authorized portfolio seed and verified restore are recorded in [production state](PRODUCTION_DEPLOYMENT.md).

## Slice 05 hosted verification - 6 December 2026

Branch commit `f7b023935b783b5de70fdb812b71767ec2a2b1ca` passed [GitHub Actions run 47662711520](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/actions/runs/47662711520). `npm ci`, `npm run verify` (74 tests, production and Worker builds, compiled smoke), 13 Playwright scenarios each in Chromium, Edge, Firefox and WebKit, and `npm audit --audit-level=low` (zero vulnerabilities) passed. The suite verifies the tenant-context finance-preservation scenario and checks that an approved PayBill channel renders property, building, house number, PayBill and collection reference values in the intended recipient's campaign preview. Existing server tests verify that delivery confirmation rechecks access and eligibility. The campaign remains in preview and sends no notice.

This is cross-browser branch evidence, not a new live release. Live production remains `0.9.5-a267cf0`; Playwright WebKit does not replace physical iOS/Safari, Android, screen-reader, authenticated customer or provider acceptance.
