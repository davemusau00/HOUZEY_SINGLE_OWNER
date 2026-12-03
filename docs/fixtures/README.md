# Acacia Court synthetic fixtures

These fictional records mirror the example in the HOUZEY blueprints. They contain no real phone numbers, payment instructions or provider transactions. All amounts in CSVs are integer KES minor units. Business dates use EAT. The owner and agency variants are separate test books for the same case.

## Set up the test property

Start with an isolated local database using the [local run commands](../../README.md#start-the-packaged-build). In **Properties → Add property**, use property code `ACACIA`, authority reference `demo-mandate-v1` and PayBill alias `paybill-demo`. For an agency replay use bank alias `bank-agency-demo` and 8% fee. For an owner-operated replay use alias `bank-owner-demo` and zero fee. Open June 2026 with zero openings. Upload the CSVs using the normal finance controls.

## Run the agency case

1. Use `rent_roll.csv` to create the B04 tenancy with reference `HZ2047`, monthly rent KSh 20,000 and fixed June water KSh 1,400. Issue `BILL-2606-0042` on 1 June 2026, due 5 June. Capture the designated deposit separately from dues.
2. Import and verify `paybill_statement.csv` and `bank_agency.csv`. The KSh 18,000 and KSh 6,000 PayBill payments cover the bill and leave KSh 2,600 credit. The KSh 24,000 PayBill settlement moves cash to the bank. The separate KSh 20,000 bank credit is a deposit. Receipt `RCT-2606-0024` is the second PayBill payment.
3. Record the 8% fee and paid KSh 2,000 repair `ACR-014`. At 30 June the bank balance is KSh 40,400 and the owner has KSh 16,400 payable. Publish `OS-2606-0042` v1 and use the July line to record external confirmation of the remittance. The bank then holds KSh 24,000 of protected funds.
4. Compare against `expected_balances.csv`. `control_journal.csv` provides balancing examples for both books. Review the illustrative chart and timing with the accounting lead before using it as a live mapping.

## Roll the agency fixture into July

1. In the working desk, open the approved June book and select **Start next month**. Verify July opens with KSh 40,400 bank, KSh 0 PayBill, KSh 16,400 payable and KSh 24,000 protected.
2. Use the same rent-roll CSV and approve the July bills. Stage [bank_july_agency.csv](bank_july_agency.csv) with KSh 40,400 opening and KSh 24,000 closing. Stage the PayBill header with KSh 0 opening and closing.
3. Approve July. Inspect the KSh 16,400 debit dated 3 July, the KSh 0 owner payable, the KSh 24,000 protected balance and the unchanged June approval digest. See the [rollover guide](../ROLLOVER.md).

## Run the owner managed case

Repeat the incoming activities and repair using `bank_owner.csv` in a distinct owner workspace. Display KSh 42,000 closing cash, KSh 24,000 deposit/credit/earmarked balances and KSh 18,000 cleared rental cash after the repair. Billing and payment outcomes agree with the agency case. The cash position supports a property close in the owner workspace.

## Edge cases to replay separately

| Case | Change | Expectation |
| --- | --- | --- |
| Replayed sources | Supply `DEMO-6K-0001` through a confirmation and a repeated statement from the same scoped account. | One canonical payment, one set of allocations, retained source links. |
| Lost payment proof | Submit `DEMO-6K-0001` as tenant evidence before the verified row. | A case holds applicable nudges. The amount due stays at the last verified figure until posting. |
| Late full reversal | After agency remittance, reverse `DEMO-6K-0001` when the credit remains unused. | KSh 3,400 due restored, KSh 2,600 credit reversed. Finance reviews affected owner and protected funds and prior period stays available. |
| Operating handoff | Stage an owner workspace for 1 July while 30 June remains agency-owned history. | Only authorised records and approved openings move. An attempted overlapping billing window is held. |

The date and references are sample display values. If the document service generates different internal IDs, assertions compare source relationships and figures and track the fixture ID mapping.


## Additional movement types

| Value in `event_type` | Rail | Amount and reference |
| --- | --- | --- |
| `deposit_refund_debit` | Bank | Negative minor units. Use the verified tenancy collection reference and exact external transaction key. |
| `reversal_debit` | The original rail | Negative original amount. Put the original transaction key in `transfer_id`. Use the new external transaction key and actual value date for the debit. |
| `repair_debit` for an approved operational expense | Bank | Negative minor units. Use the supplier invoice reference stored in Owner accounting. The close verifies approval and the recorded amount when the reference matches. |

The receipt or protected-funds position updates through the book’s approval. Keep the external file or page reference when transcribing a single movement. Use the [local rehearsal](../../README.md#practice-with-nine-roles) for the seeded cross-role scenario.
