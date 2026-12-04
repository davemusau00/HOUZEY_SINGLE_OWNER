# HOUZEY ERP v0.8 workflow coverage

The pre-consolidation demo is archived at Git commit `c3c11dbc7d7b330dbba61dde5b07661e78b554c4`. This release restores the following workflows inside the signed-in application. Each row gives the current entry point and the record to verify. The [local rehearsal](../README.md#practice-with-nine-roles) supplies separate account URLs for the Acacia scenario.

| Demo surface | Current entry point | Result to check |
| --- | --- | --- |
| Today portfolio and activity | **Today** | Property and month filters, bills and protected balances, open tasks and recent property activity. |
| Work queue and quick actions | **Work queue** or **+** in the header | Finance and procedure tasks join operational assignments, move-outs, expenses, payment evidence and failed notices. An open task links to its record. |
| Properties and rent-roll import | **Properties → Manage units and tenancies** | Persistent unit codes, vacancy and current tenancy. Merge existing issued IDs or preview a canonical CSV, confirm and download its archived source. |
| Property visits and unit checks | **Properties → Check units** | Save what was found, mark missing details, send it for review and add checked units to the live register. Follow the review from Work queue. |
| Tenancy lifecycle | **Tenants** | Lease creation, effective-dated renewals, end-exclusive move-out and finance follow-up. Earlier issued rent records remain immutable. |
| Bill runs | **Billing → Open book → Set up and issue rent** | Stage a draft from the property register or a CSV, refresh before issue, archive an unissued draft and approve using the applicable account. |
| Payments and reconciliation | **Payments → Reconciliation** | Upload both sources or transcribe a single external transaction, verify exact value dates and amounts, resolve references and tie both accounts. |
| Deposit and payment corrections | **Payments → Deposits** and the book’s **Deposits, credits and corrections** | Record external refunds and reversals, retain original evidence, and apply or remove credit in an open book. |
| Missing payment enquiries | **Tenant portal → Help** and **Payments** for finance | Staff or tenants record the reported destination. An authorised reviewer links a matching approved receipt, records separately verified destination evidence, or saves a tenant-facing decision. |
| Owner accounting | **Caretaker portal → Expenses**, **Owner accounting** and approved book | Spending request, decision, revised estimate, actual invoice, independent verification, and bank debit evidence. Approved books show protected cash, published statements and proof of external owner payout. |
| Checklists and readings | **Checklists**, **Meter readings** and the caretaker portal | Schedule and review recurring checks. Send failed items to Repairs. Record water and electricity values, view usage and verify evidence. |
| Repairs and field notes | **Repairs** and **Caretaker portal → Repairs** | Request, assign, start, finish, close or reopen. Compare internal notes with the separate tenant updates. Save a device draft while offline and submit after reconnecting. |
| Team inbox, bell and tenant notices | **Messages** and **Notifications** | Durable threads, replies, read markers, recipient-specific alerts, draft and deliver a notice, failed outcome and retry. The tenant reads delivered notices in **History**. |
| Tenant, owner and caretaker portals | **Property portal** | Tenant bills, receipts, credit, deposits and service enquiries. Owner and delegated owner see approved statements. Caretaker sees assigned units and jobs. English and Kiswahili controls are available. |
| Documents and receipt printing | **Documents**, **Bills and receipts**, or portal history | Scoped bill, receipt and statement registers, browser print or PDF, standard pages and an 80 mm receipt layout. |
| Reports | **Reports** | Daily collection pace, payment methods, monthly trend, due ageing, occupancy, owner position, links to supporting records and CSV export. |
| Settings, role access and guides | **Settings** and **Help** | Activate and revoke property grants. Independently approve PayBill channels and tenancy instructions. Use searchable guides, saved learning progress and procedure review. |
| Structured PayBill references (local candidate) | **Property settings → PayBill channels**, **Tenancies**, **Tenant portal → Rent**, monthly rent roll and **Payments → Reconciliation** | Configure `{account_prefix}#{building_code}{house_number}`, generate at onboarding, preview/review selected migrations, show scoped copy instructions, snapshot bills and preserve exact statement evidence. Candidate matching does not post payment. |

## Operating limits and follow-up

The structured collection-reference workflow is implemented on `refactor/v0.9.5-experience` and remains a local candidate pending full release validation and a separately approved deployment. The currently live Slice 04 has not been changed by this work.

| Area | Release behaviour | Follow-up |
| --- | --- | --- |
| Accounts | Private hosting authenticates the user. Property invitations bind to an exact account and expire after 24 hours. Book reviewer grants use a separate control. | Onboard real staff and portal users with approved Site access and verify provider-level MFA and recovery. |
| Billing | Independently reviewed first-month openings, optional calendar-day proration, fixed utilities, verified meter-based utilities and separately approved charge adjustments. | Confirm client terms and final metered charges at handover. |
| Corrections | Actual debits support independent full or partial reversal, with a linked receipt correction and retained carry amounts. | Rehearse representative bank reversal cases and verify unusually old reversals with the archived source. |
| Providers | Approved instructions link PayBills to receiving accounts. Owner-operated books can reconcile each bank account. Tenant notices and finance alerts are delivered and tracked in-app. | Verify a live bank adapter and external SMS delivery against approved accounts and contracts. |
| Evidence | Source CSVs, repair photos and expense evidence have role-checked private download paths. | Agree retention, volume limits and hosted restore procedures. |
| Field drafts | An open caretaker workspace can save limited drafts for 24 hours and submit on reconnect. The installed app offers an offline page and opens authenticated records online. | Verify installation and the full reconnect flow on intended Android and desktop devices. |
| Printing | Standard page and 80 mm layouts work through browser print. | Test the thermal layout with the intended browser and actual printer driver, paper profile and cutter. |
| Storage scale | Each property has a bounded, versioned operations record. Financial evidence and events have independent storage and approvals. | As message and job volume grows, move open work and communication history to paginated record tables and schedule recovery rehearsals. |

The current navigation and layout were adapted for persisted records and role-based access. The original browser-only role switch and data reset are kept in the archived demo. Use [Acacia rehearsal](../README.md#practice-with-nine-roles) to exercise independent roles locally.
