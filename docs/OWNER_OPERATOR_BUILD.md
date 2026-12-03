# Owner-operator implementation

## E00 baseline

The Site source was checked out on `main` at `8845713f72e3583495a4176fca8691702c5e8fd7`. Its application source matches the complete v0.6 package. The archived demo at `c3c11dbc7d7b330dbba61dde5b07661e78b554c4` used seeded client-side records and a role switch for the demo shell alongside a separate authenticated finance flow. Its current equivalents were checked against the route map below.

Node 24.22.3 and npm 11.19.1 ran `npm ci` and `npm run verify`. The baseline passed 24 tests, both builds and the compiled application smoke check, including local migrations and a legacy book lineage. The repository has no separate lint or typecheck script. The existing React/Vite client and Worker use the same API and migrations with D1 on the hosted app and SQLite on loopback. The current branch stays on that stack so the property workflow can sit beside existing records and bill history.

| Entry point in the current app | Baseline observed in source and tests | Reuse or follow-up |
|---|---|---|
| Today, Work queue, notification bell | Server-derived activity, scoped tasks, read state | Reuse for review and correction tasks |
| Properties, Properties → setup, Units, Tenants | Persistent property setup, unit and tenancy register, CSV import, effective-dated terms, move-out | Add field checks and review; staging and import preview remain separate work |
| Property books, Billing, Payments, Reconciliation, Deposits | Working manual finance and evidence-based close on a monthly book model | Retain live paths and legacy records. Map opening balances, dual channels, claims, partial reversals and the future journal against acceptance tests |
| Owner accounting | Working expenses and approved statement/payout evidence from v0.6 | Maintain historical books and calls; scope new owner-operator finance to v1 |
| Repairs and Messages | Working assignments, field notes, threads and in-app delivery | Checklist runs, meter reads and external SMS remain pending |
| Documents | Scoped bills, receipts and statements, A4/80mm browser print layouts | Physical print tests and reprint/correction gates remain pending |
| Reports | Server-derived collections, arrears, occupancy and owner position with CSV | Preserve existing queries; reconcile expanded reports against future ledger/close gates |
| Settings and account panel | Hosted sign-in and revocable property grants, unit assignments and manual payment instructions | Reuse for scoped E02 testing; invitations, MFA/recovery and approved payment destination controls remain E01 work |
| Property portal | Scoped tenant, owner, delegated owner and caretaker views. Limited field drafts on the device | Keep existing views; verify v1 tenant identity and time-limited access, field sync and installability separately |
| Search, Help and procedures | Server-scoped search, contextual guides, persistent learning and procedure review | Reuse the shared shell, buttons, form fields, panels, status labels and guides |
| /demo | Redirects to the current app | Historical browser-store demo is in Git |
| /live, /ready | Worker and local readiness checks | Production monitoring, restore and migration rehearsal are release work |

## First vertical slice

1. Keep the existing signed-in property boundary. Allow assigned front-desk staff to record a unit check and property operators and managers to review it. Use server-side roles for all transitions and keep drafts private to their authors.
2. Let the operator save a property before account references are available. Keep the existing validation on opening a finance book.
3. Capture a new or existing unit, location, observation date, occupancy, condition and any missing records. Save a draft, send it for review, send it back with a reason, or add the checked unit to the register. Record unknown rent as missing and use the existing tenancy workflow for confirmed terms.
4. Use existing operation revisions, idempotency, the activity log and work queue. Extend the existing unit locator with optional floor labels and preserve the block/unit key and legacy IDs used by finance.
5. Verify SQLite persistence, scoped reads and writes, retries, duplicates, the normal finance draft entry point, and desktop and mobile interactions. Requirements covered here are PROP-01, the registry portion of PROP-02 and relevant UX-01 states. CSV preview (PROP-03) and the financial opening-balance gate (FIN-01) are separate slices.

## Verification

Branch `feature/owner-operator-property-checks`, 3 December 2026 EAT. `npm run verify` passed 27 tests, the client and Worker builds, and the compiled smoke check.

| Requirement | Evidence |
|---|---|
| PROP-01 | `tests/operations.test.mjs` verifies same labels across properties and blocks, duplicate prevention within a block and reuse of the ID when checking an existing unit. |
| PROP-02 (unit-check workflow) | The API tests exercise author-only drafts, property and role checks, review and corrections, notifications and queue links, a concurrent retry, restart persistence and a single publish event. A unit with missing rent stays out of the draft. After a verified tenancy is recorded, the normal bill workflow uses its terms. |
| UX-01 (new screens) | Chromium walkthrough using the live local API covered setup without payment references, keyboard navigation, draft, review-task handoff, publishing, reload, register and contextual Help. The property-check form and review fit a 360 px frame without horizontal overflow. |

The browser walkthrough found an existing Help Center crash when sections supplied separate IDs and labels. The shared tab control now supports those sections and the string labels used in reports and the work queue.

## Data and rollback for the property-check slice

This slice uses additive fields within the existing per-property operation record and the existing change log. No schema migration or seed data is required. Evaluate any rollback against a copy of the database first. Older code can read the unit register but may reject a rent draft for a newly added unit with missing rent. Preserve the database and use the current build for rent preparation if returning temporarily to an older UI. Prior issued documents are retained through their existing immutable snapshots.

## Owner-operator update v0.7

The continued build starts from property-check commit `a86cea5`. It keeps the React client and shared SQLite/D1 API. The existing financial book model continues to post rent, deposits, external statement evidence and monthly closes. The new workflows use that live register and finance model.

| Requirements | Working in this build | Evidence and remaining acceptance |
|---|---|---|
| PROP-03 | Server-validated preview and confirmation of the canonical UTF-8 CSV. Row issues, unchanged records, checksum, revision and protected source retention. | API test covers invalid and repeat imports, concurrent requests and source access. Broader column mapping and Excel import remain future work. |
| PAY-01, PAY-06, PAY-17, TEN-01/02 | Approved channel directory with separate receiving accounts, shared-account configuration and tenancy-specific instructions. Reported destination and verified receiving evidence stay separate on enquiries. | API test covers two channels against one account, private tenant views, matching an approved receipt and retirement. Dedicated per-channel statement reconciliation and bank callbacks are release work. |
| CARE-01/02, ALERT-01/04/06 | Assigned one-time, daily and weekly checklists with correction, approval, urgent repair escalation and persisted notifications. | API test covers visibility, persistence across restart, review and retry with one repair. Schedules derive due windows online. A scheduled external reminder worker remains pending. |
| CARE-03/04 | Caretaker request, independent approval, revised estimate, actual supplier invoice and independent verification. The verified invoice uses bank debit evidence in an approved book. | API test covers eligibility, over-budget control, independent verification and bank evidence. |
| CARE-05, BILL-03 | Structured water and electricity readings with exact usage, approval, evidence and work queue. | API test covers ordered readings, assigned units, duplicates and corrections. Usage-based billing remains pending. |
| PWA-01/02/03/04/05 | Install manifest and offline page. An open caretaker session can save repairs, field notes, checklist progress, spending requests and readings as expiring drafts, then submit after reconnecting. | Worker test covers cache exclusions and fallback. Browser and device acceptance of the full offline and installation flow remains open. |
| UX-01, HELP-01 | The same workspace navigation exposes new forms, rule explanations, review states and scoped links. | Browser walkthrough exercised setup, checklist schedule creation, PayBill proposal, CSV preview and confirmation, and meter usage. Settings and meter forms fit a 360-pixel frame without horizontal overflow. |

`npm run verify` passed 33 automated tests, the React and Worker builds and the compiled release smoke check.

Defer live bank callbacks, SMS delivery, reauthentication/MFA acceptance, first-month opening-balance migration, usage-based utility charging and physical printer acceptance until their contracts or pilot inputs are available. Use the existing manual finance and signed-in communication when rehearsing day-to-day work.

The upgrade adds a forward-only migration for import evidence, checklist templates and occurrences, and meter readings. Preserve these tables and back up the database before a rollback. Older frontend or API code can be restored without dropping the new schema. Prevent parallel editing across different application versions during rollback because an older operations client cannot present the new workflows.
