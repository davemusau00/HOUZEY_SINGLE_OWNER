# HOUZEY ERP operator guide

Version 0.9.5 · Property operations and books. See the [finance and operations handoff](FINANCE_RELEASE.md) for transaction examples and [account access](ACCOUNT_ACCESS.md) for phone account setup and recovery.

Use Today for portfolio work and Property books to prepare or review a reporting month. The **Help** button opens the Help Center. The **Search** button finds books and their supporting records. Both are in the desk header. On a narrow screen they appear as a help icon and a magnifying glass.

On a phone, use **Today**, **Properties**, **Payments**, and **Queue** in the bottom bar. **More** opens the rest of your workspace, including **Property settings** and **Login accounts** when you have access. On desktop, use the sidebar. You can also open **Property settings** from an authorized property overview. Select a property, then open **PayBill channels**, **Integrations**, **Billing policy**, or **Property access**.

Select your account button in the top bar to open **My HOUZEY account**. On desktop it opens a menu without moving the page; on a phone it opens a bottom sheet. **Personal information**, **Notifications**, **Change password**, **Active sessions**, **Help & support** and **Sign out** open from that menu as separate actions. Password edits ask you before discarding unsaved values. The account menu is for your sign-in and device settings; property configuration remains under **Property settings**. Tenants use the same sign-in address and see their scoped **Tenant portal** after their property access is activated.

Tenants use the same sign-in address. Once you activate their tenancy access, they land in **Tenant portal**. **Rent** shows their balance and payment instructions and links to **Report a payment** and **Request a repair**. **Notices** opens the scoped inbox with search and read filters from the desktop portal tabs or mobile navigation; opening a notice records that it was read, while **Mark all notices as read** does not mark each item as opened. Tenants can change English/Kiswahili interface labels under **My HOUZEY account → Language**; message wording stays in its authored language. **History**, **Statements**, and **Help** remain available in the portal.

## Production onboarding

1. Activate the owner and sign in at `https://houzey.mazaoyako.co.ke`. Follow the [production owner setup](ACCOUNT_ACCESS.md#set-up-the-production-owner).
2. In **Properties → Add property**, enter the approved property details. Open **Manage units and tenancies**. Enter the actual units and leases, or use the register CSV preview and review any errors before importing. Check lease dates, rents and collection references against the owner's records.
3. Invite the independent finance reviewer through **Login accounts** and grant **Finance** under **Property settings → Property access**. In **PayBill channels**, submit each confirmed channel with its receiving account, legal holder and payment reference rules. Have the reviewer approve the proposals under **Destination changes**. Select one receiving account for both channels only when both settle there.
4. Complete **Rent setup** and select **Open first book** for the agreed reporting month. For existing balances, use **First-month opening balances** to stage the verified arrears, credit, deposits and cash from the day before the new period. Have the reviewer compare the source and approve the opening before issuing bills. When each channel settles to a distinct account, use **Use separate receiving accounts** and reconcile one statement per account. See the [finance handoff](FINANCE_RELEASE.md#first-month-and-approved-opening).
5. Invite tenants through **Login accounts**, then make the exact tenancy grant in **Property settings → Property access**. Share activation or property invitation links privately. Ask the first tenant to confirm their instructions, balance and available documents from a phone. Repeat for the other PayBill channel where applicable.
6. Keep using receiving statements to verify payments and allocate them to the intended tenancy. A tenant payment enquiry stays pending until Finance verifies the receiving transaction. Use **Messages → Tenant notices** for in-app notices. **Property settings → Integrations** shows SMS disabled and the current manual or BUNI onboarding status for each approved channel.

### Current production walkthrough records

The live owner workspace already contains **Jacaranda Court** for a complete records-to-reports walkthrough: Blocks A (12 units), B (18) and C (24); 39 current tenancies; 15 vacancies; 12 former-tenancy history records; November and December 2026 reporting books; 18 reconciled receipts across two channels; three unconfirmed claims; and 48 water/electricity readings awaiting review. Choose Jacaranda Court and December 2026 in **Reports** to inspect collection pace, channel totals, occupancy, balances and unit-level meter review counts.

The payment records were reconciled by the application against owner-authorized **fabricated** statement rows. HOUZEY records them as verified within that evidence workflow, but no bank or PayBill provider confirmed that funds were received. Do not use these receipts, claims or balances to manage an actual tenancy or make a financial decision. The November book is closed; December remains open. The meter readings are fictional and pending; take physical readings before approving them or using them for billing. The 12 former tenancies have no portal access. No tenant accounts or grants were created for Jacaranda Court.

Do not add real tenant grants or configure live collection instructions on this property until the owner has replaced and independently checked the fictional tenancy, payment and meter records. No production KCB channel or credential has been configured. The interface has no walkthrough banner. Audit and source records retain fictional provenance so these entries are not mistaken for provider-confirmed transactions.

### Structured PayBill references — code deployed, live setup still pending

The structured reference controls, tenant inbox/mobile navigation and searchable tenant context switching are included in production release `0.9.5-a267cf0`. No actual bank-confirmed PayBill destination, account prefix, block code or tenant mapping is configured for Jacaranda Court. Use the review flow only after the receiving account, legal holder and format have been confirmed with the bank; do not use the fictional collection aliases in tenant instructions.

The candidate uses `{account_prefix}#{building_code}{house_number}`. House numbers are registered as text, so keep leading zeroes. Building codes must be explicitly assigned to existing blocks; they are never inferred from the building name.

1. In **Units**, enter the actual house number for each unit. In **Property settings → PayBill channels**, submit a structured channel with its confirmed PayBill, receiving account, prefix, template and explicit building codes. Keep the new structured channel unassigned.
2. Use **Bulk reference migration** to preview a block and effective date. Review missing house numbers, conflicts and already-current units. Select only ready tenancies and submit the preview for independent Finance/operator approval. Existing instructions stay active until approval and the effective date.
3. For a new tenancy, choose an approved channel in the tenancy form. HOUZEY generates and saves the reference server-side. Request a separately reviewed override when the bank confirms an exception; do not change the structured reference in the lease renewal form.
4. Tenants open **Rent** in their portal and copy the displayed PayBill and account number separately. Check both values against the approved bank instructions before sharing.
5. Rent-roll and statement imports keep the exact source reference, including `#` and case. A matching statement line remains a reconciliation candidate until existing source and approval checks pass; it does not post money by itself.

## 1. Set up and work in Properties

1. Sign in. In **Properties**, choose **Add property** and enter its name, short code, manager and owner. You can add the account labels and management reference later in **Rent setup**.
2. Once rent setup is complete, choose a month under **Reporting books** and select **Open first book**. If the property has existing balances, stage and independently approve the opening evidence before issue. Subsequent months open from the approved close.
3. Prepare the rent draft from the live register or upload a reviewed CSV. **Last issued rent roll** shows the most recent roll you can access and its original source link.
4. Use **Work queue** to open the next action for your role. The queue links to the actual rent roll, reconciliation, close, rollover or submitted procedure. Use **Refresh** after a different person advances a book.
5. In **Help → Tours**, choose your role walkthrough. **Show section** highlights the corresponding control when a suitable book is open. **Read guide** explains any step. Select **Exit tour** or press Escape to leave. Resume from the saved position in **Help → Tours**.
6. Use **Help → Tours → Getting started** to revisit onboarding. **Remind me tomorrow** defers the prompt for 24 hours.

For practice, use the [Acacia fixtures](fixtures/README.md) in an isolated local database or a designated test workspace.

### Who does what

| Task | Owner-operated book | Agency book operator | Assigned finance reviewer |
|---|---|---|---|
| Create the book and stage the rent roll | Prepares | Prepares | Reviews staged rent roll |
| Approve and issue bills | Confirms | Hands off | Approves |
| Import statements and fix reconciliation | Prepares and verifies | Prepares and verifies | Reviews evidence |
| Prepare the reconciled close | Prepares | Prepares | Reviews candidate |
| Approve and publish close | Confirms | Hands off | Approves |
| Open the next reporting month | Opens | Opens with current reviewers | Verifies carried balances and reviews next close |
| Confirm an externally executed owner payout | Applies to agency books | Provides evidence | Confirms exact bank debit |
| Maintain property procedures | Agency feature | Creates, edits and submits | Returns for correction or publishes |

For an agency handoff, the reviewer opens **My HOUZEY account** and shares their account ID with the operator. The operator enters it under **Finance reviewer access** in the agency book. The reviewer also needs access to the Site. To pick up an update made by the other person, select the same book again in the sidebar or reload the page.

## 2. Use the searchable manual

Open **Help → Guides**. Search a transaction term or a question, for example `settlement`, `source CSV`, `approve close` or `why won’t my close approve`. Search checks the guide steps, prerequisites, evidence notes, FAQs and tour instructions. Each guide identifies the person responsible, inputs, steps, record saved and evidence to check. Select **Mark as read** to retain it in your personal progress. **Go to this section** returns to the relevant section when it is available in the book you already have open.

| Guide | Where to start | What to verify before continuing |
|---|---|---|
| **Set up a property and its first book** | **Properties → Add property → Setup guide** | Correct property code, mandate, operating mode, distinct bank and PayBill aliases, month and zero opening balances. Record the agreed fee for an agency book. |
| **Review and issue rent bills** | **Set up and issue rent → Rent issue guide** | Eligible full-month tenancies, unique occupied references, rent and utilities, authority and approved opening balances. Verify the issued bill under **Bills and receipts**. |
| **Import bank and PayBill statements** | **Reconciliation → Statement guide** | The opening and closing figures agree with the external statements. Use the supported UTF-8 CSV headers and the book’s two account aliases. |
| **Resolve reconciliation blockers** | Guidance beside the individual blocker | Verified tenancy references, tied accounts, correctly accrued fees and repairs, and protected tenant funds. |
| **Fix a PayBill settlement mismatch** | **Fix settlement mismatch** beside the settlement blocker | One debit and one credit with a common transfer ID, equal amounts and valid dates. Check both source CSVs. |
| **Prepare and approve the month-end close** | **Close awaiting approval → Close guide** | Bank and PayBill balances, protected cash, receipts, approved repairs and fees. Once approved, print the signed-off statement and download the journal. |
| **Confirm an external owner payout** | **Owner remittance → Remittance guide** | An external bank debit after cutoff matches the entire approved payable. Open the recorded bank row to verify the confirmation. |
| **Start the next reporting month** | **Next reporting month → Rollover guide** | The approved close provides the new book’s openings. Check carried entitlements, balances and bank evidence by value date. |

CSV column definitions and expected fixture values are in the [Acacia fixture notes](fixtures/README.md).

### Example · Resolve a settlement blocker

1. In the owner-operated Acacia book, stage the rent roll, approve bill issue and stage only the **PayBill** statement. The reconciliation identifies a settlement with a missing side.
2. Select **Fix settlement mismatch** beside the blocker. Look for one `settlement_debit` on PayBill and one `settlement_credit` in the bank. The `transfer_id` must match. Compare equal amounts with opposite signs. Check that the bank credit date is on or after the PayBill debit date and that both are within the reporting month.
3. Select **Go to this section**. Stage the bank CSV with the verified external closing figure. On this fixture, the bank ties at **KSh 42,000.00** and PayBill ties at **KSh 0.00**. Each difference should be **KSh 0.00**. Inspect the staged originals in **Evidence and activity**.
4. Verify the close. It records **KSh 24,000.00** in protected cash and **KSh 18,000.00** in cleared rental cash after the paid repair. Print the statement and download the approved journal to trace both legs of the settlement and the receipt allocations.

For the agency version, the reviewer approves issue and close from their account. The agency fixture ties **KSh 40,400.00** bank cash to **KSh 24,000.00** protected cash and **KSh 16,400.00** payable to the owner after the fee and repair. The reviewer can confirm the corresponding 3 July bank debit under **Owner remittance**. The June snapshot remains the cutoff record.

Open July from **Next reporting month**, verify its **Opening balances**, then stage the July statements. July posts the 3 July bank debit once and retains the June approval as its opening evidence. The [rollover guide](ROLLOVER.md) has the replay steps and expected balances.

## 3. Find a book, bill, receipt or source CSV

Open **Search** and type at least two characters. Search returns books, documents and operational records within your current memberships. Select a result to open its property book and the relevant section. Bill and receipt matches open **Bills and receipts** and focus the matching row when it is visible. Source matches also offer **Download CSV** for the exact original.

| Find | Search by | Example |
|---|---|---|
| Property book | Property name, code or `YYYY-MM` period | `Acacia Court` |
| Issued bill | Bill ID, unit or block, collection reference or tenant on the filed rent roll | `HZ2047` |
| Verified receipt | Receipt ID, external transaction reference, unit or value date | `DEMO-6K-0001` |
| Source CSV | Filename or external source reference | `bank_agency.csv` |

Receipts from **Verify and allocate payments** appear in search as soon as they are issued. If you get **30+ results**, enter a longer ID, name or reference. Search matches contiguous text. A book that is no longer assigned to you disappears from search, and its files require fresh access on download.

## 4. Manage agency procedures

An agency book can keep its own instructions for handoffs, approved source checks and evidence filing. Open **Procedures** in its header, or **Help → Property procedures** while the book is open. The **Published** view is the current guidance for that property book. **Manage & review** shows the working revision and its status.

1. The agency operator opens **Manage & review → New draft**, enters a title and plain-text procedure, then selects **Create draft**. A useful procedure covers responsibility, required inputs, steps, evidence and escalation.
2. Save edits before choosing **Send for review**. The title and body are fixed while the draft is under review.
3. The assigned finance reviewer opens the book and the procedure marked **In review**. Use **Publish procedure** when the instructions are ready. Use **Return to draft** with a specific review note when the operator needs to make corrections.
4. People with access to the agency book can find the published copy by title or body. To amend it, the operator selects **Start a revision**. The published copy remains available during the next review. The reviewer’s publication replaces it with the approved revision.
5. If HOUZEY reports that a procedure changed, select **Reload procedures** and compare the latest revision with the action you were about to take.

### Example procedure · Month-end evidence handoff

```text
Owner of this procedure: Agency book operator
Prepare: Approved rent roll, both collection CSVs, verified bank and PayBill balances
1. Match the external transfer ID and the two equal settlement sides.
2. Attach the verified source references and confirm both differences are zero.
3. Prepare the reconciled close and tell the assigned reviewer which book month to open.
4. File the approved statement and journal CSV under the reporting month.
Escalation: Return the close for reconciliation if any source or balance needs correction.
```

## 5. Resolve common problems

| If you see | Try this |
|---|---|
| The agency approval button is unavailable | Verify that the account is the assigned independent reviewer, then reopen the book after the operator stages the roll or prepares the close. |
| A tour step has no **Show section** action | The named section becomes available at the relevant stage. Open a book in the correct mode and role, or continue with **Read guide**. |
| The Help Center shows a progress error | Read the guide and retry progress when the connection returns. A failed save leaves the walkthrough on its current step. |
| Search has no result for a payment | Check the exact external transaction key, verify that the book is assigned to you, and check that the close has been approved. The original CSV can be found by its filename or source reference. |
| The procedure review screen is stale | Reload procedures, read the current revision and check whether the reviewer returned or published it. |

The [implementation and maintenance notes](HELP_SYSTEM.md) cover the state model, API, release checks and remaining improvements.


## 9. Set up the day-to-day workspace

1. Open **Properties → Add property** and save the property details. You can start recording units while you gather the information needed for **Rent setup**.
2. From the property detail, choose **Check units** for a property visit or **Manage units and tenancies** to open the register. If the property already has issued books, select **Import filed register** to retain tenancy IDs used on receipts and statements.
3. In **Tenants**, record names or aliases, verified contact references, effective dates, language, monthly rent and collection references. Select an existing tenancy to add a renewal or record a move-out. The end date is exclusive. For a move-out, confirm key handover and ask Finance to complete the balance review from **Work queue**.
4. Open the first book from the property detail or use **Start next month** from an approved book. In the new book, stage from the live register or a reviewed CSV. Compare draft amounts and eligible tenancies. Refresh or archive the draft before issue if changes are needed.
5. In **Property settings → Property access**, draft the role for the recipient’s HOUZEY account ID. Verify the exact tenancy or caretaker units. Select **Create invitation link** and share it privately with the intended account. The signed-in recipient accepts it within 24 hours. You can also activate a verified account directly. Use the separate reviewer control for independent agency approval.
6. In **Property settings**, record operator-approved payment instructions in English and Kiswahili. Confirm a tenant sees their own reference with those instructions in **Rent**.

### Check units during a property visit

1. Select **Check units → Start a unit check**. Pick an existing unit or add the label on the door. Include the block and floor if they help someone find it.
2. Enter the date, what you found about occupancy and condition, and the records you used. Leave unknown details as **Still to check** or mark them for follow-up with a note.
3. Select **Save draft**. Open the saved check and choose **Send for review**. The property operator or manager can open it from the **Work queue**. If they send it back, read the reason, correct the draft and send it again.
4. **Add to unit register** creates a new unit. **Confirm unit check** updates observations for an existing unit. Record verified lease terms in **Tenants** before charging rent. The rent draft source note shows how many units still need attention.

## 10. Run a repair across roles

1. Report the job through **Repairs → Request a repair**. A tenant can use **Property portal → Help** for their own unit.
2. Open the job from the manager’s Work queue. Assign an active caretaker whose grant includes the unit. Use urgency and the tenant-facing update field to communicate the next step.
3. In the caretaker portal open **Repairs**. Start work, enter an observation or field note, and mark work done. If the portal is open and the connection drops, use **Save on this device** and submit the draft within 24 hours after reconnecting.
4. Check the job timeline. Close the repair once verified or reopen it and assign the next action. The tenant can read the status and public updates under **Help**.
5. If work creates an expense, use **Owner accounting → Add an expense** and link the repair. The authorised reviewer approves or returns it. Capture the supplier’s actual debit in the bank statement using the same reference and amount.

## 11. Track team messages and tenant notices

To receive browser alerts for new team messages and tenant notices, open **Notifications → Push notification settings** and choose **Turn on for this device**. Allow the browser prompt. On iPhone or iPad, add HOUZEY to your Home Screen and open the installed app before enabling push. Each device needs its own permission. Use the same settings to turn push off for that device.

Push alerts contain a generic message. Open the alert to read the message or notice in your signed-in workspace. Signing out stops push on that browser. Open the Notifications bell to read alerts whenever browser push is unavailable.

- In **Messages → Team inbox**, choose a property and start a thread with one person or the team. A recipient follows their bell alert, reads the thread and replies. The field workspace has the same property conversation under **Messages**.
- In **Messages → Tenant notices**, choose an exact tenancy and language. Draft the rent reminder, inspection notice or custom message. Review the saved text before choosing **Deliver to tenant portal**.
- A failed delivery means the tenancy has no active account. Correct the access grant and select **Retry delivery**. View each attempt under the notice. The tenant opens delivered notices from **History** or their alert.

## 12. Capture and review payment evidence

1. A tenant reports a missing payment from **Help**. Staff use **Payments → Record payment evidence**. Use the exact transaction key, value date, amount and tenancy.
2. Verify the source statement in the reporting book. Upload the bank or PayBill CSV or choose **Record one statement transaction** and transcribe the external reference and balances. Review the reconciliation blockers and approval stage.
3. In **Payment evidence and enquiries**, open the case. Link a matching approved receipt and add a tenant-facing reply. If the source cannot be verified, record the outcome as unconfirmed.
4. To record a deposit refund or a reversal, stage the completed external debit. Review the protected balances and reversal provenance under **Deposits, credits and corrections**. To use held credit, enter an authorised amount and reason for the exact tenancy. Check the approved journal after close.

## 13. Review reports and print documents

Use **Reports** to filter by property, legal owner and month. Under **Arrears**, the due-date outlook groups outstanding issued bills by days until or after each original due date. Switch between total amount and bill count. Select a bucket to filter the same report table to its supporting bills; select it again to clear the filter. The chart uses the reporting snapshot and does not send reminders or change a balance. The separate arrears-ageing report keeps its existing age bands. You can also select an arrears band to list bills, a monthly trend bar to change the month, or a row to open its source. Export the active report as CSV or print an A4 copy. Open books show verified activity and a working reconciliation. Approved financial figures use the approved snapshot.

Use **Documents** to find a bill, receipt or statement. Open the book and choose Print, or print the receipt from the tenant’s History. Select **Print 80 mm** for a compact receipt. Choose the paper size and 100% scaling in the printer dialog. Choose **Save as PDF** when you need an electronic copy. A later request keeps the receipt number and adds **Copy**.

## 14. Rehearse with Acacia Court

Start `npm run rehearse` from a built or extracted release. Open the printed operator, reviewer, tenant and caretaker URLs in separate tabs. Confirm June’s approved reports, take ownership of the sample repair, reply in the team inbox, deliver the notice, and find it in the tenant’s portal. Use the July book to practice month-end review. The rehearsal data is disposable and is separate from the normal local workspace.

Use `npm run rehearse:login` to practice individual phone accounts and account recovery. Sign in with the printed owner credentials in one browser profile and the tenant credentials in another. Request a tenant reset from the sign-in form, open the owner’s bell alert and approve the request after rehearsing verification. Try the issued link once and confirm that the previous tenant session ends.
