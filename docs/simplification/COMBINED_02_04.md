# HOUZEY | Combined implementation slices 02–04 (cumulative with 01)

Baseline `refactor/v0.9.5-experience`, `819b88bc71161b2a3dcfc85f521053cc8eb092a1`. The repository's branch list was rechecked via GitHub. Clone remains blocked by DNS. This package extends the first source-pinned patch; it is not a full checkout. No remote writes, production migrations, banking calls or message dispatch.

## Slice 02: financial architecture + planning outlook (S03)

- `shared/simple-outlook.mjs` aggregates the existing `applicableTerms`, `calcBill` and `billingReadings` using authorised property contexts. Lease-based expected rent is a planning figure, not an issued bill, cash or outstanding balance. Missing registers, invalid domain calculations and uncertain occupancy suppress the complete aggregate. Unexpected errors propagate. Existing policies handle proration and readings; UI must never infer payment status from expected amounts.
- `tests/support/continuous-rent-proof.mjs` implements an isolated SQLite append-only event spike, with transactional occurrence and movement keys, stable fixture receipts, allocation/reversal replay, protected deposits, credit and suspense. See ADR below. It is deliberately NOT called from application routes, workers, production migrations or screens.
- Existing source `nextPeriod()` derives account opening and reversal history from the approved close. Removing that requirement outright is not safe. The continuous approach is a promising engineering option, not an approved production financial authority. See FINANCE_ADR_02.md.

## Slice 03: daily rent/payment interaction (S04)

- Simplified rent rows carry an authorised existing tenancy identifier. Report payment opens the existing evidence form with tenancy preselected only if present in the scoped operation model. The server's existing `payment-evidence` workflow still creates a review record, not a receipt. Existing evidence and payment verification stay separate.
- Verify payment opens the existing `daily-payments` section on an issued book. The user must use actual receiving evidence and existing verification/allocation commands. Payment review shows stage-specific action cards and offers reconciliation and deposits under advanced records. Missing month remains explicit, not paid or zero. Property choice preserves quick-create destination for portfolio shortcuts.
- No automatic production recurring issuance or book-free payment posting yet. Two-month test proves only the isolated fixed-term workflow. Existing data remains authoritative.

## Slice 04: repairs, expenses and messages (S05/S06 entry)

- Owner repairs show open, urgent, in-progress and closed job counts plus closure progress; buttons use existing repair filters and creation workflow. Existing assignment, tenant-visible/private history and evidence actions remain available.
- Expenses page prioritises existing expense creation and review, then caretaker requests. Counts describe records and not actual payment or month cash. Financial statements and protected funds are moved under progressive disclosure. No automatic expense approval or fabricated bank payment. Existing independent agency approval remains unchanged.
- Group messaging shortcut routes to existing Broadcasts for operator/manager roles. Existing recipient filtering, draft, preview, approval/confirmation and delivery records remain the authority. No new message engine, automatic dispatch, SMS claim or notification side effect. Other roles keep existing messaging access.
- Existing tenant and caretaker screens unchanged apart from optional props that default to prior behavior; no full redesign in this slice.

## Integration and acceptance

Run the complete existing verification before and after applying. Check desktop/mobile accessibility, property and membership switching, report period changes, restricted roles, valid and invalid tenancy preselection, source book deep links, empty/closed finance months, duplicate taps, failed form submits, repair/expense evidence, notices and campaign preview. Use an isolated rehearsal database with synthetic data and disable live providers. Keep the opt-in simple view until the S03/S04 release gate is passed. Actual integration, browser tests and user acceptance still pending.
