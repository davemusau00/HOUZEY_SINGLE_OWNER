# HOUZEY ERP month-to-month rollover

Version 0.6 · Operator and engineering guide

## Open the next month

1. Open the last approved property book. Under **Next reporting month**, review the approved close and confirm **Start next month**. The operator opens the book. For an agency book, verify the finance reviewer list before starting because those grants carry into the new book.
2. In **Opening balances**, check the prior statement ID, approval digest, bank and PayBill cash, prior bills by tenancy and protected balances. Use **Open prior book** to inspect the source close if you have access. The previous book links forward from **Next reporting month**.
3. Stage the rent roll for the new month. The owner-operator or a separate agency finance reviewer approves bill issue using the book’s normal rules. Verify the updated tenancy list. A successor with all units vacant can issue a zero-bill month and still reconcile prior balances.
4. Stage the new month’s original statements. Enter the actual opening and closing balances per rail. The opening must equal the prior approved closing balance for that account. A rail without movements uses a header-only CSV and equal opening and closing balances.
5. Resolve any blockers and prepare the new close. The approver reviews owner remittances from the bank statement along with both account ties, fees and protected funds. Approve the new close and retain the statement and journal export.

## What carries forward

| Balance | Source and treatment |
| --- | --- |
| Bank and PayBill cash | Per-rail balance at the approved cutoff. The next month reconciles its own movements from those openings. The PayBill clearing control requires a zero balance at approval in the current workflow. |
| Rent and fixed-utility arrears | Remaining balances on each original bill. The bill ID, tenancy, original due date and amount survive the handoff. |
| Refundable deposits and tenant credits | Protected balances grouped by tenancy, including tenancies with no new bill. The working book retains these amounts as separate liabilities. |
| Earmarked utility cash | Approved utility cash held in the prior month plus any newly collected water amounts in the current month. |
| Accrued fees | Unpaid management fees are brought forward. A bank fee debit can settle an existing liability. New management fees accrue on rent cash applied in the current month. |
| Owner position | Owner payable for an agency or cleared rental cash for an owner-operated book. A bank owner debit in the successor draws on the opening agency payable. |
| Confirmed future debits | Externally confirmed agency remittances retain their bank transaction key, date, amount, reference, source hash and original evidence location until they match a statement in their value-date month. The amount is reserved in the carried owner payable. |

A new rent payment clears older outstanding bills for the verified tenancy first. Within each bill, rent is applied before fixed utilities. Any remainder is recorded as tenant credit. The receipt records each bill allocation in the successor’s approved snapshot. A collection reference shared by two carried/current tenancies produces an exception until the operator identifies the verified tenancy and records the reason.

## Acacia agency acceptance case

| Check | Expected result |
| --- | --- |
| June approved close | Bank **KSh 40,400**. Owner payable **KSh 16,400**. Protected cash **KSh 24,000** made up of **KSh 20,000** deposit, **KSh 2,600** tenant credit and **KSh 1,400** utility cash. |
| July opening | Same balances as the June cutoff and a link to the original June approval digest. July rent and utility charges are issued against the July rent roll. |
| 3 July bank statement | **DEMO-BANK-PAYOUT** posts one **KSh 16,400** debit to owner payable and credit to bank cash. The approved posting references the July bank evidence and the original June confirmation if recorded. |
| July approved close | Bank **KSh 24,000**, protected cash **KSh 24,000**, owner payable **KSh 0**. The two account differences are **KSh 0**. July rent and utility receivables total **KSh 21,400** in the fixture. |
| August opening | Bank **KSh 24,000** and July’s **KSh 21,400** unpaid bill. The July payout has cleared and its key is unavailable for another owner debit in the chain. |

In an agency Acacia practice book, stage the June fixture statements and publish the June close with the assigned reviewer. Select the staged 3 July line in **Owner remittance** and confirm it. The operator can then open July. Upload the original rent-roll fixture for July, [bank_july_agency.csv](fixtures/bank_july_agency.csv) and the PayBill header with zero balances. Approve July with the assigned reviewer. The June **Approved record SHA-256** still identifies its original published snapshot.

If July opens before the external confirmation, stage the completed debit in the month of its bank value date. The independent reviewer approves the debit as part of that month’s close. A confirmed debit dated further ahead carries as reserved payable through the intervening months, then reconciles against the matching bank row.

## API and persistence

- **Command** `POST /api/v1/books/{id}/commands/start-next-month` with the standard same-origin JSON request, a stable `Idempotency-Key`, and `{ "version": <reviewed book version>, "input": { "confirm": true } }`. The response is the existing or newly opened successor view. The source must have an approved close and the actor must operate the book.
- **Atomic write** The source revision stores the successor link. In the same D1 batch, the server inserts the successor, copies current book grants and writes its opening event. The batch uses the source version and current role to accept one successor. Retries and concurrent confirmations resolve to the same linked book.
- **Evidence chain** The successor stores the prior statement ID, book ID, period and digest with the opening details. Posting the opening balances produces journal rows linked to that source. The approved successor digest covers those opening values, the new statement evidence and the resulting postings.
- **Payout identity** In-period owner debits are matched by bank key, date, amount and reference for a previously confirmed payout. The canonical statement parser collapses duplicate copies of an identical row. Stage and payout operations also check earlier approved months in the same lineage for a posted bank key.
- **Access** Review access is a snapshot of current grants at rollover. Subsequent changes are made per book. Prior book views and CSV downloads each check access to their own record.
- **Compatibility** The opening and successor metadata use the existing book-state JSON and immutable event structure. Existing standalone books can be rolled forward from their approved snapshot. See the [engineering guide](IMPLEMENTATION.md) for property identity and migration notes.

## Verification and workflow boundaries

- The automated Acacia tests exercise separate operator and reviewer subjects, repeated rollover requests, opening mismatch, missing or conflicting bank evidence, duplicate rows, August key reuse, grant scoping and evidence access.
- Additional cases cover the oldest-bill allocation, an all-vacant successor, paying an existing fee liability, a late confirmed payout and a debit reconciled after rollover had already started.
- Start a new standalone book from verified zero openings. Linked books use successive months under the same property configuration and account aliases. Finance records carrying through an agency handover or changed bank alias require a separate transition workflow.
- The working build carries prior deposits and tenant credits as liabilities. A refund or explicit use of existing credit is a separate accounting action. The operator stages bank evidence and the authorised reviewer confirms it.

See the [operator guide](OPERATOR_GUIDE.md) for the main desk and [fixture notes](fixtures/README.md) for the original datasets.


## Refunds, credit and receipt reversals

Record a completed deposit refund as a bank `deposit_refund_debit` in its value-date book. It reduces tenant-held funds. Record a full payment reversal as `reversal_debit` on the original rail, with the original transaction key in the transfer ID column. An eligible earlier receipt can reopen the original rent and utility receivables in the linked book. Its approved source statement remains available. Insufficient cash or available held balances prevents approval.

Apply held credit from **Deposits, credits and corrections** in an issued book. Use an authorised amount within the available credit and outstanding balance. The application moves money between ledger accounts without adding bank or PayBill cash. The approval and journal retain the allocation evidence.
