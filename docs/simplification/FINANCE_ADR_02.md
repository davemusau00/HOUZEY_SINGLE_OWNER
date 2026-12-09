# S03 architecture decision record | Continuous obligations spike

Status: candidate for engineering review, not production approval. Scope: fixed full-month rent with synthetic transactions only. The baseline's authoritative accounting and payment provider records are untouched.

## Evidence and choice

- `server/books/commands.mjs`: `issue-bills` requires staged rent roll and review; `verify-payment` requires issued/open book; `prepare-close` requires a reconciled proof; `start-next-month` requires closed stage and calls `nextPeriod`.
- `server/books/rollover.mjs`: opening includes verified cash, arrears, holds, payouts, reversible receipts, statement provenance. Copying an unclosed book as an approved opening would invent a reconciliation.
- `server/books/repository.mjs`: successor and historical reversal restoration use rollover. This is an interdependent data lifecycle, not a presentation problem.
- `server/operations/register.mjs` and `billing-policy.mjs`: existing calculation handles prorations, meter readings, effective lease terms and approved collection destinations. Reuse in final recurrence engine; do not substitute simplistic full-month calculations for these policies.

Candidate B separates charge occurrence and verified receiving evidence from month-end reporting. Prove it in `tests/support/continuous-rent-proof.mjs` before migration. No parallel production financial writers. Existing approved snapshots are immutable. Payment source truth remains actual receiving evidence; the spike's `fixtureVerified` flag is test-only and must never be accepted by a production endpoint.

## Demonstrated fixture (amounts below in KSh)

| Event | Dec outstanding | Jan outstanding | Verified rent applied |
|---|---:|---:|---:|
| Dec rent 10,000 issued | 10,000 | not issued | 0 |
| Dec payment 4,000 | 6,000 | not issued | 4,000 |
| Jan rent 10,000 issued, no Dec close | 6,000 | 10,000 | 4,000 |
| Jan verified payment 8,000 | 0 | 8,000 | 12,000 |

The test uses oldest original due date first; this is a proposed policy, not yet an approved production allocation rule. A different agreed policy may apply. Charges preserve original period and due date. Receipt IDs remain stable on retry/restart. Overpayments are separately held, not automatically applied to a future bill. Full externally evidenced reversals restore debt or protected balances. Unallocated credits never generate a tenancy receipt. Append-only SQLite events run inside a transaction; the test proves rollback on conflict and replay after restart.

## Required before choosing and enabling production authority

1. Inventory and map all authoritative data: original issued bill snapshots and adjustment chains, prior arrears, verified payment allocations and receipts, credit/deposit/refund, unapplied transactions, reversal remainders, receiving account identifiers, source hashes and access rights. Preserve explicit KCB account reference `account_prefix#building_codehouse_number`, including leading zeroes and existing historical references. The spike is not a migration script.
2. Add an approved per-property authority/version and cutover checkpoint, with no legacy/new dual posting. Migration must work against a copy; reconcile exact minor-unit totals by tenancy, receiving account, bill, protected fund and transaction. Fail if any unresolved provenance or duplicate identity. No manufactured bank opening or close.
3. Implement a transactional production repository and authenticated commands around validated source evidence; resolve reference ambiguity server-side; derive stable keys from actual receiving-account ID and provider-specific transaction identity, not amount or phone. Use existing permissions, evidence files, financial review and audit. Real provider contract remains subject to KCB onboarding. Retain original immutable receipts and external references.
4. Reuse `calcBill`, effective terms and approved billing policies; implement recurrence with durable calendar/job policy in EAT, unique occurrence constraints, safe catch-up, issue snapshot and transactional outbox. Confirm mid-month changes, move-out, no-rent, partial period, utility and missing readings policy. Do not automatically bill future months before the approved issue date. Define how to handle late events and prior-period reports.
5. Implement partial reversals, explicit credit allocation/refunds, unallocated resolution, split/multi-tenancy payments, multi-account reconciliation and transfers, corrections, snapshots and reporting parity. The spike implements only full reversals; no migration of historical balances, partial reversals, manual credit application, formal accounting journals, bank reconciliation, notification outbox, actor authorisation, signed receipt documents or provider integrations. It assumes synthetic known tenancy and account IDs, not verified source adapters. Replay is linear and suited only to small tests.
6. Test role/tenancy boundaries, SQLite concurrency and restart, backup and restore, cutover delta replay, immutable historical report parity, external statement reconciliation, reversals and rollback/forward recovery. Approval from product owner and financial reviewer, then enable only on isolated pilot data. Do not deploy based on a passing spike.

## Production gate

Two operating months with December unreconciled; January rent and verified payment must work without requiring Dec close; actual imported bank balances and protected balances must still tie exactly. No financial record can exist in two active authorities. Until this gate passes, keep existing finance operations and clearly label the opt-in UI pilot.
