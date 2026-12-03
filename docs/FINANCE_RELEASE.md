# HOUZEY ERP v0.8 finance and operations handoff

This guide covers the manual-first owner-operator release. Start with the [README](../README.md) to run the app and the [operator guide](OPERATOR_GUIDE.md) for screen-by-screen use. The original [product and engineering specification](PRODUCT_AND_ENGINEERING_SPEC.md) and [acceptance gates](ACCEPTANCE_TESTS.md) remain the product contract. [Release validation](RELEASE_VALIDATION.md) records the checks exercised for v0.8 and the remaining customer acceptance work.

## Architecture and entry points

| Layer | Location | Responsibility |
| --- | --- | --- |
| Application shell | `src/App.jsx`, `src/lib/api.mjs` | Navigation, property context, fresh reads, idempotent commands, pending and failure states, dialogs |
| Book workflows | `src/features/books/BookView.jsx`, `DailyFinance.jsx` | Openings, rent staging, receipt posting, account evidence, independent correction review, close and rollover |
| Property operations | `src/features/operations/` | Register, settings, usage readings, repair, expense evidence, tenant balance, disputes and reminders |
| Reports and documents | `src/features/operations/portfolio.jsx`, `src/features/documents.jsx` | Filtered reports, CSV exports, print layouts and tenant statements |
| HTTP and identity | `server/runtime.mjs`, `server/http.mjs` | Hosted or loopback request entry, health, authentication mapping, private reads and origin-checked JSON writes |
| Finance engine | `server/books/` | Ledger projection, rent issue, exact movement matching, allocations, adjustments, close and rollover |
| Property services | `server/operations/` | Role and tenancy scope, policy approvals, prepared bill inputs, alerts, reports and file access |
| Persistence | `server/db/`, `drizzle/` | SQLite locally and D1 through the hosted `DB` binding, checked against the same migration lineage |
| Runtime launchers | `scripts/start.mjs`, `scripts/rehearse.mjs`, `server/node.mjs` | Compiled local app and a separate nine-role rehearsal with disposable fixtures |

The client fetches `/api/v1`. The same handlers serve the compiled Worker and the local server. The hosted identity comes from the private ingress. The local server binds to loopback and injects a single practice identity. An independent hosting setup must supply a trusted authenticated ingress that strips untrusted identity headers before forwarding.

### State and durable records

| Record | Source and lifetime |
| --- | --- |
| Property and register | `erp_property` owns the configuration. `erp_operations` holds versioned unit, tenancy, role and working records. `erp_operations_event` captures accepted changes. |
| Statements, opening and billing evidence | Original CSV and its source live in `pilot_event`. Event ID, row and hash identify the evidence in the current book or close. |
| Book and audit | `pilot_book.state_json` is the active snapshot and version. `pilot_event` records every book mutation. Approved closes freeze the snapshot and digest. |
| Receiving and allocation | A receiving credit retains account ID, external key, rail and value date. A verified entry binds the original evidence and separately records each tenancy portion or unapplied amount. |
| Receipt snapshots | Each verified portion has a stable receipt document number and sealed amount, allocation, issuer, date, destination and balance after posting. Subsequent corrections have separate entries. |
| Receipt print audit | `erp_receipt_print` holds the book and receipt number, actor, format, attempt number, timestamp and retry key. |
| Recipient alerts | `erp_finance_alert` records recipient, tenancy, source book event, destination document and read timestamp. The bell reads the user’s current tenancy grant. |
| Attachment store | `erp_record_file` binds immutable bytes and SHA-256 to a property and visible repair, expense or spending request. A record access check is required for both listing and download. |
| Meter evidence | `erp_meter_reading` keeps integer thousandths per unit with independent review and continuity. |
| Scheduling and exports | Checklists and notifications use the existing operations workflow. Print and CSV use checked server projections. |

A book write supplies the revision just reviewed and a unique `Idempotency-Key`. The server verifies scope, revision and the action’s inputs before the database batch. The batch records the event and advances the book as one operation. A retried key with the same request returns the existing outcome, subject to the caller’s current access. A changed payload under the same key or stale revision returns `409`. Operations use the equivalent per-property revision.

## Finance rules and calculations

### First month and approved opening

Create the property, record its units and effective leases, and open the first reporting month. In **First-month opening balances**, download the tenancy identifiers and the CSV template. These are real tenancy IDs from the reviewed register. Cut off source activity on the last day before the new reporting month. Allow one row per prior bill and capture held balances once per tenancy. A deposit or credit-only row can leave the three bill fields blank.

```csv
tenancy_id,bill_reference,issued_date,due_date,rent_arrears_minor,utility_arrears_minor,deposit_held_minor,credit_held_minor,evidence_reference
<registered-tenancy-uuid>,PREVIOUS-101,2026-05-01,2026-05-05,500000,0,200000,100000,HANDOVER-PAGE-10
```

Amounts in the CSV are integer KES minor units. Form amounts use shillings and up to two decimal places. A KSh 10,000 opening held in bank, KSh 2,000 deposits and KSh 1,000 tenant credit leaves KSh 7,000 available before any held utility cash or carried fees. Previous arrears are receivables. The import preserves their bill IDs and does not issue payment receipts. A separate account must approve the source. The approved balance becomes the opening journal. Once a rent roll is issued the opening is locked.

### Receiving accounts and payment evidence

A PayBill channel provides payment instructions and links to the real receiving account. Several channels can link to one account. In an owner-operated book, **Use separate receiving accounts** fixes one slot per physical statement. Account openings must sum to the approved bank or PayBill clearing opening. For independent deposits into two bank accounts use a separate statement for each. Agency books continue with their established bank and PayBill rails.

The **Statement CSV template** supplies the alias for the selected account. Use the bank’s transaction ID rather than an arbitrary row counter. The application validates signed amounts, currency, account, value date and required transfer references.

```csv
account_alias,value_date,transaction_key,reference,event_type,currency,amount_minor,transfer_id
<account-alias>,2026-06-05,EXAMPLE-001,ACACIA-101,credit,KES,400000,
```

Use `settlement_debit` and `settlement_credit` for the two sides of a PayBill settlement. Per-account statements also accept `transfer_debit` and `transfer_credit` for internal movements, and `external_credit`, `external_debit`, and `bank_fee_debit` for non-rental funds and charges. Match opposite signs, the same amount and transfer ID, and valid value-date order. Classify a failed match before close. Separate legal owners in the property setup and review cross-holder movements with Finance using the actual statements.

A staged credit is evidence. Tenant balances, the Today KPIs and verified receipts update when Finance explicitly verifies against the real receiving record. **Verify and allocate payments** can post up to 12 distinct tenancy portions from a single physical credit. The remaining portion sits in suspense and receives no tenant receipt. Complete its verified allocation before close. Each allocation applies to older eligible bills first and then to rent before utility within each bill. A surplus stays as protected credit. A deposit credit stays a separate refundable liability. The account plan and transaction keys retain the link to the receiving movement through month-end.

### Billing policy and adjustments

**Settings → Billing policy** accepts an approved proration option and optional water and electricity rates in KES minor units per metered unit. Only a separate authorised account can approve the proposed settings. A blank water rate uses the lease utility amount. Electricity is added when its rate is approved. Rates apply to the preceding month’s approved readings. A change of occupant or unsupported partial meter reading needs an evidenced final calculation. The app blocks automatic meter charges in that case.

For proration, each applicable term contributes its full-month amount multiplied by days covered. Add the terms for the tenancy and divide by the number of calendar days in the month. Round once per component to the nearest cent. Start dates are inclusive and end dates exclusive. A replacement occupant produces their own line and bill. The server validates calculated CSVs against the current register, policy and readings before staging. The issued file and calculation reference stay locked. Meter usage is attributed to the correct preceding period and computed with integer arithmetic.

Use **Bill adjustments** for a documented rent or utility debit or credit against a current bill or carried outstanding bill. The preparer proposes the amount and the reviewer independently posts it. The approval checks the latest verified unpaid component before reducing a charge. The journal records the adjustment against receivables with no cash movement. The original bill amount, ID and prior approved close remain available. This release carries the adjusted outstanding amount forward.

To reverse actual received cash, stage the external debit and choose **Payment corrections**. For a partial reversal of a split payment, select the exact original receipt. Approval checks the source, the remaining amount and sufficient protected funds. Reversal of credit or deposit held comes before reopening allocated charges. Charge allocations are unwound in reverse order. The tenant’s statement and receipt show linked corrections, preserving what the original receipt stated. A cash correction after close posts in the eligible later book.

### Month-end and rollover

1. Check the authority, issued rent and current verified positions.
2. Finish classifying statement movements and verifying the remaining allocations. Review pending adjustments, reversals, deposits and expense evidence.
3. Tie each receiving account or legacy rail. Inspect transfers, rent collected, protected credit and deposits, held utilities, fees, expenses and allocated owner funds.
4. Prepare the close and review its computed totals and evidence. Approve with the account permitted by the book’s operating mode. Store the journal, statement and publication digest.
5. Open the next month only from the approved close. Verify account openings, tenant balances and reversible receipt provenance before issuing.

Open books provide both a verified projection and a working statement reconciliation. Legacy books still support posting remaining matched statement activity at close. An open book or a mere payment claim cannot mutate an earlier approved month. HOUZEY records evidence of external movements and does not initiate payments or settlements.

## Reports and printing

| Reporting surface | Figures and evidence |
| --- | --- |
| Today | Issued rent and utility bills, verified rent applied, outstanding and overdue amounts. A staged payment changes these figures only after verification. |
| Collections | Active selection’s gross and net receipt amounts, actual channel where recorded, receipts, corrections and value-date collection pace. Suspense is shown separately. |
| Arrears | The outstanding portions of original bills. Day bands are 1–30, 31–60, 61–90 and 91+. Due today and future due amounts are tracked separately. Current open disputes and approved billing adjustments are visible. |
| Accounts | Each account’s approved opening, verified position, working ledger, staged statement total and variance. Open the underlying book to inspect a discrepancy. |
| Occupancy | Distinct units and occupied unit IDs from the issued rent roll, or confirmed operational records for properties without an issued roll. |
| Owner position | Approved property statements, paid repairs, accrued management fees, protected balances and available funds. |
| Tenant statement | Signed-in tenancy only. Lists migrated arrears, charges, receipts and revisions, with current due, tenant credit and deposit figures. Available as CSV and browser print. |

Filter by period, property and legal owner. The active report uses the same filtered rows for its visible table, CSV and A4 rendering. CSV amounts explicitly name KES minor units and text is spreadsheet-escaped. Dates are in the reporting month and local business date uses Nairobi time. Historical report lines use the approved book position when available.

**Print receipt** renders A4 and **Print 80 mm** renders the same receipt in a black-and-white thermal layout. Both put the amount, document number, issuer, value date and issue date at the top and show allocations, held credit, deposit and correction details where applicable. The first request has the original number, and subsequent requests are marked **Copy** across either format. The print audit records the request even if the browser print dialog is cancelled. Browser **Save as PDF** provides the electronic document.

Select A4 or the printer’s 80 mm profile at 100% scaling and turn off browser headers and footers if they overlap. Thermal CSS uses an 80 × 200 mm page with 4 mm margins and a 72 mm content column. The client printer and driver determine paper feed and cutting. For acceptance, compare a long name, wrapped transaction reference, split allocation and correction in both portrait A4 and the target thermal device.

## Operational workflows

- **Staff and tenant onboarding**. Once a recipient has Site access, verify their HOUZEY account ID, draft the exact role and scope in Settings, and create the invitation. Deliver the link through the approved channel. The signed-in recipient confirms access and the link expires after 24 hours. Replacing the link invalidates its predecessor. A grant can be revoked in Settings. Application grants do not change the hosting audience or the identity provider’s MFA setup.
- **Disputes and reminders**. The tenant opens Help and disputes an amount on a visible outstanding bill. Finance receives a scoped review alert. The case preserves the amount, reason and response. A review does not itself change receivables. Finance can separately approve an adjustment. In Payments, staff preview and explicitly send an in-app reminder for the overdue undisputed portion. HOUZEY checks the latest book and property versions, current amount, grant and duplicate history at dispatch. An amount that changed must be reviewed again. This is in-app delivery.
- **Repair photos and invoice files**. Open the saved repair, property expense or caretaker spending request and select **Repair photos** or **Evidence files**. JPEG and PNG are supported for repairs, and PDF is also supported for expenses. There are up to six distinct files per record and a 700 KB server limit per file. The browser resizes eligible oversized photos before upload. The stored bytes and hash are the exact uploaded result. Repair photos are visible to people with current access to that repair. Finance files follow the spending or expense scope. Downloads use a private attachment response.
- **Recipient notifications**. Bill issue, verified receipt and independent finance corrections write tenant alert rows with the book change. Current grants govern visibility and mark-as-read. A signed-in tenant follows a bill alert to Balance, a payment alert to History and a correction alert to Statements. The existing property inbox holds repair, checklist, expense and team handoffs.
- **Caretaker drafts**. Limited drafts saved in the open workspace are bound to the account and property and expire after 24 hours. Reconnect and submit with the saved version. If the server rejects stale access or a revision, review the current record before sending. Private API data, attachments and reports use online access.

## API contracts and extension points

These paths are relative to `/api/v1`. A book command takes `{ "version": 4, "input": { ... } }` at `POST /books/{id}/commands/{action}`. A property action takes the same envelope at `POST /properties/{id}/operations/{action}`. POSTs use the same application origin, JSON and a fresh `Idempotency-Key`. Retain the key for the identical retry.

| Action or endpoint | Required inputs and result |
| --- | --- |
| `stage-opening` | `name, csv, source, bank, paybill, waterHeld` and optional `feeOutstanding`. Stages reviewed cash and historical bill/hold rows. |
| `review-opening` | `decision` (approve or return), `digest, reason` and `confirm` for approval. Only another eligible account can decide. |
| `configure-receiving-accounts` | `confirm, accounts[]` with `id, rail, opening`. Selects actual statement accounts before staging statements. |
| `account-statement` | `account, name, csv, source, closing`. Uses the account plan’s approved opening. |
| `account-entry` | `account, type, key, date, reference, amount, closing, source, confirm` and optional `original` for matching transfer or reversal. Uses a signed amount. |
| `verify-payment` | `rail, key, note, confirm`, optional `channel` and `parts[]` of `{ tenancy, amount }`. Returns the revised book and its verified receipts and suspense. Use the staged canonical key shown by the book API. |
| `request-reversal` and `review-reversal` | Request `rail, key, note` and the exact `receipt` for a partial split case. Review the request `id` with `decision, note, confirm`. |
| `request-adjustment` and `review-adjustment` | Request `bill, component, direction, amount, date, note`. Review `id, decision, note, confirm`. The component is `rent` or `water` and direction is `credit` or `debit`. |
| `billing-propose` and `billing-review` | Propose `{prorate,water,electricity,note}`. Review with `{id,decision,note}`. Optional utility rates are integers or null. |
| `dispute-open`, `dispute-review`, `arrears-remind` | Submit `bill,amount,note`. Review `id,decision,note`. Dispatch an in-app reminder with the reviewed `bill,amount`. |
| `attach-evidence` | Send `kind,recordId,name,type,contents` as base64 in the JSON envelope. Follow the active record scope. |
| `grant-link` | Operator sends the draft grant `id` and the SHA-256 `hash` of a newly generated link token. The digest expires after 24 hours. |
| `POST /properties/{id}/accept-invitation` | The authenticated recipient sends the original `token` with an idempotency key. The property grant stays scoped to the intended account and recorded role. |
| `GET /properties/{id}/files/{fileId}` | Private byte download. Content-Disposition is attachment and the current grant is validated. |
| `POST /properties/{id}/receipt-prints` | Send `bookId,receipt,format` with an idempotency key. Format is `a4` or `thermal`. Returns a canonical document and copy number. |
| `POST /finance-alerts/{id}/read` | Send `{}`. Marks the viewer’s own active recipient row. Repeats keep the original read timestamp. |
| `GET /portfolio?period=YYYY-MM&property={id}&owner={name}` | Returns scoped reporting projections, correction summaries, documents, reconciliation and filters. |
| `GET /properties/{id}/operations` | Role-projected register, field operation, collection, tenant, arrears and evidence metadata. |

Build provider integrations at the verified evidence and delivery boundaries. An incoming bank record needs an approved adapter, authenticated source, canonical identity and exact cents before it can be used for finance verification. An SMS delivery worker needs its own queue, provider attempt IDs and status from signed or otherwise authenticated provider responses. Preserve in-app alert behavior when adding an external channel. The local build and rehearsal are manual-first.

## Deployment and recovery

1. Run `npm ci` and `npm run verify` on Node.js 22.13 or newer. Keep the lockfile and test results with the release record. The ZIP ships a verified compiled app and a source copy.
2. Keep the private hosted identity and the existing D1 binding. Run forward migration `0005_finance_documents.sql` from the Drizzle journal. SQLite dev and compiled start apply migrations via `user_version`. The migration adds tables and indexes and preserves previous book data.
3. Rehearse the migration and rollback against an isolated copy before upgrading a client database. Keep the previous deployable version available. If rollback is needed, restore application code while retaining applied additive schema and archived records. If any v0.8 book changes have been posted, pause book writes before rolling back the runtime because earlier code cannot project new finance fields reliably.
4. Check `/live`, `/ready` and `/api/v1/session`. Open reports as operator, check review access with a separate authorised account, and confirm customer accounts and document access.
5. Review logs by correlation ID and keep statement evidence in the approved evidence store. A 409 calls for reloading and comparing the current record. A pending request can be retried with the original key. A close discrepancy calls for comparing original statements and approved balances.

### Local encrypted snapshot and restore

Set `HOUZEY_BACKUP_KEY_FILE` to a readable passphrase file outside the project. Keep it separate from the backup and use the customer’s approved secret storage. The scripts also accept the passphrase on standard input. Use paths appropriate to your system.

```sh
node scripts/backup.mjs create .houzey-local/pilot.sqlite /private/backups/houzey-2026-12-03.houzey
node scripts/backup.mjs restore /private/backups/houzey-2026-12-03.houzey /private/rehearsal/restored.sqlite
HOUZEY_LOCAL_DB=/private/rehearsal/restored.sqlite node scripts/start.mjs
```

Snapshot reads a consistent SQLite state, including committed WAL data, through `VACUUM INTO`. The file uses a random salt and nonce with scrypt and AES-256-GCM. Restore authenticates the ciphertext, runs SQLite integrity and foreign-key checks, and writes only to a new path. Use a staging directory with space for the working copy and encrypted file within the 256 MB snapshot limit. Keep a recoverable copy in the customer’s approved location. Recheck record counts, a known approval digest, section totals and an evidence sample after restore. Hosted D1 uses its own recovery workflow. Verify its separate snapshot restore on the intended deployment.

## Customer cutover checklist

| Before real data | Evidence to retain |
| --- | --- |
| Roles and recovery | Approved Site audience, expected HOUZEY account IDs, current property grants, independent reviewer, revocation and account recovery drill |
| Register and cutover date | Verified units, active and former tenancy IDs, signed terms, meter rate policy and opening ledger with source references |
| Receiving and reporting | Verified account holders, approved PayBill mappings and representative bank evidence. Review same-account settlement, partial and wrongly attributed payments. |
| Documents and operations | Physical A4 and 80 mm prints, intended Android devices, working file permissions, evidence of alerts and operator walk-through |
| Recovery and handover | Isolated hosted restore, checked financial snapshots, agreed provider configuration and two independently run monthly closes |

