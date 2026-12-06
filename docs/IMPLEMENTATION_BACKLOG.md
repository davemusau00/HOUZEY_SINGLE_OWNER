# Implementation backlog and delivery tracker

This backlog separates shipped code from remaining acceptance. Use each row's evidence and status; a feature being present does not prove live customer or device acceptance. The current v0.9.5 release is recorded in the [release handoff](RELEASE_CANDIDATE.md). Slice 05 hardening continues against the [acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv).

The v0.9.5 Experience, Insights & Connect work is tracked separately in [the implementation status](refactor-v0.9.5/IMPLEMENTATION_STATUS.md) and its [acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv). The structured collection-reference and tenant inbox/mobile-navigation code is included in production release `0.9.5-a267cf0`; no real destination is configured, and Jacaranda Court has no tenant grants. Shared interaction controls and tenant workflows are implemented; remaining gaps are listed in Slice 05 status and the tracker.

| Epic | Priority | Deliverable | Dependencies | Acceptance IDs | Status |
|---|---|---|---|---|---|
| E00 | P0 | Repo audit, build/test baseline, route inventory, reusable component map, migration strategy | Source checkout | UX-01 | Local baseline verified |
| E01 | P0 | Auth, invitation, MFA, membership, property/tenancy scopes, audit | E00 | AUTH-01–05 | Existing hosted sign-in and property grants audited. v1 acceptance pending |
| E02 | P0 | Property register, census/import, units, tenant/lease lifecycle | E01 | PROP-01–03, LEASE-01 | Property checks and canonical CSV preview/import verified locally. Expanded import mapping and tenancy lifecycle pending |
| E03 | P0 | Approved opening balances, ledger, billing, arrears, deposit/credit | E02 | FIN-01–04, BILL-01–02, ARR-01, LEASE-02 | Planned |
| E04 | P0 | Manual payment inbox, receiving channels/accounts, claim, allocate, reversal, transfers, statement import | E03 | PAY-01,04–17 | Dual-channel setup, evidence and tenant assignment verified locally. Dedicated dual-account reconciliation pending |
| E18 | P0 | Structured collection reference generation, effective-dated overrides, safe migration preview, tenant instructions and statement matching | E02/E04/E08 | REF-01–26 | Code included in active release `0.9.5-a267cf0`; REF-01–25 have local scenario evidence, REF-26 retains a rendered-variable scenario; real production account configuration remains pending |
| E05 | P0 | Immutable receipt snapshot, A4/80mm layouts, print/download/reprint | E03/E04; actual printers | DOC-01–06 | Planned |
| E06 | P0 | KCB onboarding and adapter, sandbox/live verification both channels | Bank contract; E04 | PAY-02–04,16–17 | External dependency |
| E07 | P0 | Notification outbox, in-app inbox, SMS delivery, reminder policy, tasks and internal threads | E01/E03/E04, SMS access | ALERT-01–04,07, ARR-03 | Scoped in-app alerts and tasks verified locally. Scheduled and external delivery pending |
| E08 | P0 | Tenant portal identity, balance, instructions, documents and claims | E01–05/E07 | TEN-01–02,04 | Tenant-specific approved instructions and payment claim workflow verified locally. Identity acceptance pending |
| E09 | P0 | PWA foundation, installability, offline drafts/sync, device security | E01, start early | PWA-01–05 | Manifest, offline fallback and scoped field drafts built. Physical device acceptance pending |
| E10 | P1 | Field mode, visits/promises, caretaker checklists, inspections and readings | E02/E07/E09 | CARE-01–02,05–06, ARR-02 | Checklists with linked repairs and reviewed meter readings verified locally. Visits/promises pending |
| E11 | P1 | Maintenance, work orders, expense requests, approvals, expenses/settlement, tenant repair | E03/E07/E08/E10 | CARE-03–04, TEN-03 | Caretaker spends, invoice review and bank matching verified locally. Physical operating acceptance pending |
| E12 | P1 | Utility charges, push where supported, escalation and offline update flow | E07/E09/E10 | BILL-03, ALERT-05–06, PWA-06 | Planned |
| E13 | P0 | Reports, dashboard, exports, bank reconciliation and period close | E03/E04 | REP-01–04 | Planned |
| E14 | P1 | Contextual help, operator walkthroughs, support/runbooks | Working workflows | HELP-01 | Planned |
| E15 | P0 | Production security, backup restore, monitoring, deployment, real device testing | E01–09/E13 | OPS-01–04, UX-01 | Planned |
| E16 | P0 | Migration rehearsal, signed opening balances, live cutover and client acceptance | E02–05/E13/E15 | OPS-02, REP-03 | Planned |
| E17 | P1 | Two independent monthly closes, metrics and commercial case study | Client adoption | OPS-05 | Planned |

## Implementation milestones

- M0: Audit current repository, record gaps and test commands. Start KCB and SMS onboarding, obtain printer model and actual family data samples.
- M1: Family can register properties/tenants and approve starting balances. One coherent app shell and permission model.
- M2: End-to-end manual rent bill → verified payment → allocation → A4/80mm receipt → report/close. Two independent collection configurations, including effective-dated structured references; bank integration may remain disabled and labelled pending.
- M3: Tenant portal, SMS, notification inbox and installable mobile experience working against real records. Safe field drafts and manual sync.
- M4: Bank-approved live KCB events per channel, deduplication, outage recovery and statement comparison. Release each channel separately if bank readiness differs.
- M5: Caretaker checklist/repair/expense workflows, utility operations and full reporting. Do not declare complete v1 while requested caretaker workflows are placeholders.
- M6: Signed production acceptance, migration and independent month-end operation; measured case study and agreed commercial renewal. SaaS planning only afterwards.

## Discovery and dependency register

| Dependency / question | Owner to confirm | Evidence required |
|---|---|---|
| Property and unit count, occupancy, labels, locations | Family operator | Signed census register |
| Actual two PayBills, account holders, settlement and reference format | Family finance + KCB | Sample official instructions, account mapping, statements |
| KCB Buni production eligibility, endpoints, auth, events, query, reversal, tariffs | KCB integration team | Approved contract/docs and sandbox/live tests |
| Historic arrears/deposits/credits | Family finance | Opening balance register and evidence; disputes separately flagged |
| Rent, due dates, proration, utility charges, allocation order | Family owner/accountant | Approved policy values |
| Roles, property access, approval thresholds, solo exception | Principal owner | Permission matrix sign-off |
| Printer make/model, connection, platform and paper width | Family + developer | Physical A4 and 80mm sample prints |
| SMS sender approval, provider, rates and delivery reports | Developer + provider | Real test submissions and callback logs |
| Checklist categories/recurrence, repair urgency and supplier policy | Caretaker + owner | Approved templates and escalation contacts |
| Data protection, tax/eTIMS, ownership and notice requirements | Family/accountant/legal adviser | Confirmed treatment and agreements |
| Hosting, backup RPO/RTO, support fees, exit/handover | Developer + family | Signed scope, recovery test, support terms |

## Status update template

Current evidence and the scope of the first build are recorded in [Owner-operator implementation](OWNER_OPERATOR_BUILD.md).

For each epic: commit / branch; owner; requirement and test IDs; status (not started / in progress / blocked / implemented unverified / verified / accepted); actual checks and evidence; screenshots only where useful; schema/deployment changes; remaining risk; next action. Update this file at each milestone. No percentage without a defined denominator and verified evidence.
