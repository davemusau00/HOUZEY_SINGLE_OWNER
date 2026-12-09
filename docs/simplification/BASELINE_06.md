# HOUZEY working baseline 06

Continuation of baseline 05. No previous patch is assumed applied locally or on GitHub. Target original commit `819b88bc71161b2a3dcfc85f521053cc8eb092a1`. No clone (DNS failure again), repository push, production mutation or app deployment. All 05 files and previous tests are retained. This package supersedes baseline 05 for a fresh integration.

## Changes

### One-step approved expense (real application patch candidate)

The original `server/operations/actions.mjs` allows `expense-create` for operator, manager and finance, then a separate `expense-decision`. Its independent reviewer restriction applies to agency-managed mode, not owner-managed mode. New optional `approveNow: true` is restricted to `owner_managed` + `operator`, validated server-side and requires an approval/evidence note. Existing `expense-create` still submits for review by default. Existing versioned operation write and audit path remains in use. The approval creates the same status and review metadata as the existing approved expense, but does not invent a bank debit, paid status, receipt or reconciliation. The UI choice is off by default and reset after successful submit. Finance, manager and caretaker cannot use this combined action; agency workflow unchanged. No policy change for destination or payment verification. `expense-intent.mjs` is pure, tested; integrated route and browser regression remain unexecuted.

### Current financial projection (isolated continuous rehearsal)

`server/continuous/read-model.mjs` reads the persisted SQLite ledger in one synchronous transaction and calculates current rent charged/applied/outstanding by selected charge period. Older/current/later obligations, held deposits and credit remain separate. Receipt face amount and reversed amount are distinct. It returns plan coverage (`not-yet-issued`, `needs-review`, `issued-plan-complete`); zero is not proof that an unissued period is settled. Historical imported obligations are excluded from new rent-issued totals. No claim of bank cash or profit. Period selection is explicitly a current view of that period's obligations, not a historical as-of statement; dates earlier than recorded issue/post/reversal activity are rejected. Tenant read service derives tenancy scope from the trusted membership adapter; rejects caretaker/other roles and changed membership/version; owner/finance read the approved property. This is a service contract, not an authenticated HTTP route. Actual HOUZEY runtime binding, pagination, legacy historical reporting, grant consistency, and integration tests remain required.

### Opening manifest

`prepareOpeningManifest` consumes the legacy inventory from `inspect-simple-cutover.mjs` and refuses incomplete, unreconciled, ambiguous or unsupported historical data. Preserves archive hashes, reference IDs, actual receiving snapshot, old bill identities and protected holds. Verifies source totals and reuses `stageOpening` parity check. The CLI `node scripts/prepare-continuous-opening.mjs <inventory.json> <property-id> <new-manifest.json>` writes a new private review file only; blocked status exits 2. Never commit these outputs. The current narrow adapter deliberately blocks any source containing historical receipts, reversible payments, unallocated funds, unmatched account balances, unsupported carried liabilities or unresolved inventory. This is a **limited rehearsal candidate**, not a migration solution for a normal active property. Prior receipt identities, cross-ledger replay prevention, legacy reversal rights, bank opening/cash continuity, and approved credit/refund policy require further work before cutover. It does not require closing each month in the proposed future continuous engine; it does require an independently reviewed starting financial position for this limited importer. No live ledger switch.

## Verification

84 standalone tests passed on Node v22.16.0 (69 retained + 15 new). All package .mjs syntax checks and Python integration-script compilation passed. Source inspection confirms direct expense existing policy and UI anchor. Full source-pinned apply preflight, full npm build, existing repo test suite, real browser and client acceptance not run. No approved live financial migration. No external message, real payment, or production change.

## Next gates

1. Extend historical migration to preserve all receipt/evidence identities, reversal remainders, unallocated funds and account opening values; independently compare actual imported state, not only manifest data.
2. Decide production ledger authority and transaction/locking model inside existing HOUZEY storage. Do not enable a second writer. Bind actual evidence and grant services with atomic version checks. Resolve allocation, direct expense and settlement policy explicitly with owner.
3. Bind current projections, durable scheduler, receipts and notification outbox to authenticated application services only after reviewed migration and scope tests; historical and tenant views must agree. Continue simple property, repair and expense workflows using existing verified data until then.
4. Complete actual patch preflight, full app build and regression/browser tests against isolated restored fixture. Preserve opt-in simple mode until book-independent monthly operation and financial parity pass. No automatic deployment.
