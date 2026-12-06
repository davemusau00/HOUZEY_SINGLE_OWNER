# HOUZEY collections follow-up

HOUZEY keeps a tenant claim, a verified receiving transaction, a posted payment, its allocation, journal evidence and receipt identity distinct. Use the existing Payments review flow for financial evidence and the promise workflow for a recorded follow-up. Detailed reference formats and migration review are in [Collection reference system](COLLECTION_REFERENCE_SYSTEM.md); persistent campaigns and promises are in [Slice 04 Connect](refactor-v0.9.5/CONNECT.md).

## Promise lifecycle

1. Finance or the property operator chooses the tenancy and current issued bill, records an amount within the undisputed verified balance, promise date, follow-up date, assignee and reason.
2. The assigned operator records a call, visit or message outcome. A caretaker can record contact only for an assigned follow-up and cannot approve or alter finance.
3. Finance may revise or cancel an open promise with a reason. Marking a promise missed creates no charge, penalty or ledger entry.
4. Fulfillment requires approved receipt allocations matching the tenancy, bill and promised amount. A tenant claim alone does not fulfill a promise.

Broadcasts preview eligible recipients and require an explicit confirmation. A chart click never dispatches a message. The server rechecks audience scope and financial eligibility at confirmation time.

## Provider boundaries

SMS scheduling and external SMS delivery are unavailable until an approved provider contract, sender identity and delivery semantics exist. KCB channels can be configured through the reviewed settings and manual statement workflow, but no live KCB credentials or confirmed destination are currently configured for the walkthrough property. Do not use its fabricated collection aliases for a tenant payment.
