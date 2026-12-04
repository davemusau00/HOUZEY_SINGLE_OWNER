# HOUZEY ERP v1.0
## Owner-Operator Edition — Product & Engineering Specification

**Revision:** 1.0-draft | 3 December 2026 | Kenya (KES, Africa/Nairobi)

**Audience:** product owner, designer, Codex, developers, QA, deployment/support team

**Status:** discovery-derived requirements and proposed engineering decisions; no claim of current implementation.

**Companion documents:** `../AGENTS.md`, `ACCEPTANCE_TESTS.md`, `IMPLEMENTATION_BACKLOG.md`.

## 1. Product thesis and source of truth

HOUZEY is the digital operating system of a family-run rental portfolio. During discovery, the product owner accompanied a son on a property tour: knocking on doors, consulting notebooks and handwritten receipts, calling the person with the payment-alert phone, and struggling to establish reliable arrears. The family uses two KCB PayBills and needs a practical way to handle erroneous payments. These are firsthand observations reported by the product owner, not measured performance statistics. The actual property count, rents, ownership structure, collection numbers and banking contracts are unknown.

The product should make one verified record available to authorized people wherever they work. The family should be able to answer: Who occupies each unit? What is due and why? What has arrived in each receiving account? Which money is unallocated? Who followed up and what was agreed? Which repairs and expenses require attention? What did each property earn and spend?

| Discovery observation | Product response | Proof of value |
|---|---|---|
| Fragmented notebooks | Property census, persistent tenant/lease records, approved opening balances | Every unit has an accountable record |
| Door-to-door checks | Field Mode, building directory, arrears tasks, visit history | Fewer visits solely to verify payment |
| Handwritten receipts | Immutable digital receipt, A4 and 80mm print, secure link | One number across all formats |
| Calls to payment phone | Shared receiving-account feed, review tasks and last-sync state | Authorized operators verify without that phone |
| Two PayBills | Separate channels, shared reconciliation engine | Independent and consolidated totals |
| Incorrect payments | Claims, exceptions, approved allocation and reversal | Every correction traceable |
| Unclear arrears | Charge-level ledger, aging, promises, disputes | Balance can be explained month by month |
| Collaborative family | Scoped roles, comments, task ownership, audit | No shared passwords or lost handovers |

### 1.1 Scope and product principles

Ship the single-client edition first. One organization, potentially several legal owners, several properties/blocks/floors/units, family members and caretakers. Include tenant self-service, real notifications, printing, mobile field operations, basic utilities, maintenance and expenses. Preserve future workspace IDs and configurable provider adapters. Do not expose self-service SaaS registration, subscription metering, agency commissions, automated disbursements, sales listings, native apps or a full enterprise accounting suite in this release. No custody of client funds: payments flow to the family's designated accounts. No public demo attached to live data. Prioritize understandable workflows over feature count.

### 1.2 Product status and evidence

The previous HOUZEY product blueprint reports a private finance app with property setup, rent issue, reconciliation, close, rollover, review queue, search and Help; it also reports 18 tests for the current build and 26 for the archived build at the time. Earlier reporting preview used browser-local records. These are historical reported results, not verified against a current checkout. Re-audit before reuse. No actual family records, repository checkout, KCB production access, printer, live SMS provider credentials or physical device tests were available for this specification. All proposed implementation details and acceptance targets remain to be validated. Source notes: project files `Kenyan Property ERP Blueprint.txt`, `Branch · Kenyan Property ERP Blueprint.txt`, `Design Rental ERP Integration.txt`, and the current discovery and scope discussion. The older SaaS/agency scope is deliberately deferred, not deleted from the roadmap.

## 2. User experience and roles

One coherent design system and shared backend; three user surfaces: management workspace, caretaker/field workspace, tenant portal. Management and caretaker can share the PWA shell with role-based navigation; tenant routes and private caching boundaries must be isolated. A user may hold several roles. Role plus property assignment controls data; hiding menu items is not security. Use invitations, verified contacts, account recovery, session management, MFA for privileged users, revocation and audit. No public signup. Tenant identity verification must bind to the right tenancy, not just a phone number reused by several households. Support former tenant access to their own historical documents through a controlled route, never to new occupants.

| Role | Default access | Restrictions |
|---|---|---|
| Principal owner | Portfolio reports, permissions, configuration, approvals, close | MFA for sensitive actions; audit all changes |
| Family administrator | Assigned properties, tenants, leases, billing, operations, tasks | No provider secret access by default |
| Finance operator | Receiving transactions, claims, allocations, receipts, expenses, reconciliation | Approval for high-risk adjustments/refunds; no unaudited deletions |
| Family viewer | Assigned property and financial summary, published reports | Read only; sensitive documents restricted |
| Caretaker | Assigned properties, checklists, meter readings, maintenance, visits, expense requests | No full bank feed, unrelated tenants, financial approvals or unverified receipt issuance |
| Accountant | Scoped ledger, reconciliations, exports, reports | No operating/config changes unless explicitly granted |
| Tenant | Own active/historical tenancy, bills, receipts, claims, support | No other tenant or family information |
| HOUZEY support | Diagnostic access only when authorized and time limited | No standing unrestricted access; log support access |

Approval model: default maker/checker for refunds, reversals, write-offs, opening balances, bank destination changes and expense approvals above policy threshold. For a genuinely solo owner, allow explicit separately configured self-approval with reauthentication and reason, never silently bypass controls. Caretaker cannot approve own request. Family members have separate credentials even if related. Financial access can be split by legal owner; combined reporting requires explicit grant.

## 3. Navigation, routes and shared components

Proposed route families; reconcile with actual repo rather than duplicating existing screens. Each detail route uses server-issued IDs and scope checks. All pages include appropriate loading, empty, error, offline, forbidden and success states. Provide global search with scoped results and exact transaction-code search for finance. Persistent property and period filters; filters reflected in exports. Use direct navigation to resolve alerts and tasks.

| Area | Routes / screens |
|---|---|
| Identity | `/login`, `/invite/:token`, `/recover`, `/verify`, `/mfa`, `/account`, `/sessions` |
| Management | `/app/today`, `/app/notifications`, `/app/tasks`, `/app/search` |
| Properties | `/app/properties`, `/:id`, `/:id/units`, `/:id/inspections`, `/:id/checklists`, `/:id/settings` |
| Units and tenancies | `/app/units/:id`, `/app/tenants`, `/app/tenants/:id`, `/app/leases/:id`, move-in, renewal, rent change, move-out |
| Billing | `/app/billing`, `/runs/:id`, `/bills/:id`, utilities, adjustments |
| Collections | `/app/payments`, `/channels/:id`, `/payments/:id`, `/claims`, `/claims/:id`, manual entry |
| Reconciliation | `/app/reconciliation`, `/imports/:id`, `/exceptions/:id`, allocation, reversal, sessions |
| Arrears | `/app/arrears`, promises, disputes, visit and contact history |
| Operations | `/app/maintenance`, `/requests/:id`, `/contractors`, `/inspections`, `/checklist-templates` |
| Expenses | `/app/expenses`, `/requests/:id`, approval, posting, evidence |
| Finance | `/app/finance`, ledger, deposits, credits, transfers, month-end close |
| Reports | `/app/reports`, collections, aging, occupancy, rent roll, income/expenses, reconciliations, close |
| Documents | `/app/documents`, `/receipts/:id`, `/bills/:id/print`, A4/80mm preview and export |
| Comms | `/app/messages`, threads, templates, announcements, delivery history |
| Settings | `/app/settings`, business identity, payment channels, roles, policies, notifications, printers, integration health |
| Help | `/app/help`, `/app/help/:article`, contextual guides, support request |
| Field | `/field/today`, `/field/properties`, `/field/units/:id`, census, visits, inspections, offline drafts |
| Caretaker | `/caretaker/today`, `/caretaker/buildings`, `/caretaker/checklists/:id`, maintenance, expense requests, meter readings, messages, sync |
| Tenant | `/tenant/home`, `/tenant/bills`, `/tenant/receipts/:id`, `/tenant/statement`, `/tenant/payment-instructions`, `/tenant/claims/new`, `/tenant/maintenance`, `/tenant/messages`, `/tenant/profile`, `/tenant/help` |

Shared components: responsive app shell, breadcrumbs, global search, role/property selector, period picker, amount display, KPIs, state chips with accessible text, sortable/paginated data grids, mobile cards, unit/floor explorer, tenant lookup, timeline, task panel, comment thread, evidence viewer, upload progress, sync indicator, status banner, confirmation dialog, approval drawer, allocation editor, import preview, document preview, print format selector, notification list, chart with tabular alternative, export controls, contextual help drawer. Use existing visual tokens; do not establish conflicting component packs. Mobile tap targets, keyboard navigation, focus handling, accessible labels/contrast, no horizontal scrolling for primary field tasks. Use clear Kenyan English and optionally Kiswahili templates; store language preference. All currency formatted KES consistently, all business dates Nairobi time with stored UTC instants.

## 4. Property registry, census and lifecycle

Model property > optional block > optional floor > unit. Stable internal IDs; unit labels unique within relevant building, not globally. Unit status includes available, occupied, reserved, under repair and inactive, with a history. Track physical status separately from payment status. Support tenant/household contacts, occupants, optional emergency contact, agreements, deposits, lease start/end, rent due date, rent rate history, utility policy, default collection channel and legal ownership attribution. Collect only necessary personal data; restrict sensitive identification and agreements. QR labels optional: opaque unit identifier, authenticated operator lookup, no public tenant names/balances.

Field census workflow: select property → find or create unit → capture occupancy/tenant/lease terms → record meter/condition/photos where relevant → capture notebook/receipt evidence → flag unknown/disputed data → submit for review → authorized approval and publish. Prevent duplicate units and overlapping active leases unless an explicit supported arrangement exists. Offline draft is not an approved tenancy. Import CSV/XLSX through preview, column mapping, validation, row errors and deduplication; keep source and audit. Do not silently create missing rent or dates. Verify opening balances separately from census, including arrears, advance credits and refundable deposits.

Move-in: validate vacancy, sign/attach agreement, record agreed terms and deposit charge, meter reading, key handover and condition. Billing starts on agreed date and proration policy. Renewal/rent change creates effective-dated terms; does not rewrite issued bills. Move-out: notice record, inspection, final charges, approved deposit settlement, verified external refund or offset, final statement, close lease and make unit available. Retain historical tenant access as appropriate; revoke active unit access. Formal legal notices require human review, not automated enforcement.

## 5. Billing, arrears and rental ledger

Charges: rent, water, electricity where applicable, parking, service charge, deposit, approved other charges. Each stores tenancy, period, due date, amount, type, source rule/version and issuer. Scheduled monthly billing produces preview (new, skipped, warnings), approval where configured, atomic issuance and notification outbox. Unique recurring bill line by tenancy/charge type/period/rule as appropriate; re-running never duplicates. Support exceptional billing and approved debit/credit adjustments with reason. Use effective-dated rent and due-date policies; rent increases and proration explicitly approved. Allow current-month rent vs historical arrears, not a single editable paid/unpaid checkbox.

Ledger: use double-entry or equivalent balanced journal with explicit accounts for receiving cash/bank, receivables, income, deposits liability, advance credits/unapplied funds, expenses, transfers and inter-owner settlement. Store amounts in integer cents or exact decimal; journal batch must balance per currency and legal entity. Receivables reconcile to charges less allocations and adjustments; deposits are liabilities, not income. Verified money can remain unallocated without implying earned rent. Credit may be applied to future approved charges; avoid silent movement between tenants. Historical balances imported as approved opening journals, not invented receipts. Define allocation priority with client; proposed default oldest eligible due charge first, excluding disputed charges and protected deposit amounts; explicit instructions override where approved. Record each allocation amount and charge ID. Do not allocate more than available payment/charge; concurrent allocation must lock rows and reject stale versions. Corrections are linked inverse/adjustment entries, never rewriting historical facts.

Arrears page: filter by property, tenancy, billing period, due status, age, dispute, promise and assignee. Aging is based on unpaid due-date portions at selected cutoff (1–30, 31–60, 61–90, 90+ with non-overlapping bands, e.g. 91+). Show current unpaid not yet due separately. Drill down to charge and allocation. Promise-to-pay record: amount, due date, related charges, agreed by, contact method, notes, status open/fulfilled/partially fulfilled/broken/cancelled; completion based on verified eligible payments or reviewed manual resolution. Disputes: amount, reason, evidence, assigned reviewer, state open/investigating/resolved/rejected, resolution and audit. Pause automated demands for affected amounts, not unrelated charges; set review deadline. Never auto-waive or automatically take adverse tenancy action.

## 6. Dual KCB PayBill integration and reconciliation

### 6.1 Configuration and bank onboarding

Use KCB Buni as the planned provider. The family reports two separate PayBills. Do not assume that they are both standard 522522 deposits, that they have distinct receiving bank accounts, or that either supports arbitrary house references. PayBill channel and receiving account are separate entities (many channels may settle to one account). For each channel obtain authorized holder, PayBill number, product type, receiving account identifier, allowed account/reference format, assigned properties/tenancies, settlement behavior, fees, notification access and credentials. Credentials stored server-side via secret manager/env references, masked in UI; rotations and changes audited. Verify if the bank can supply account-credit events, transaction query/verification, statements, pre-validation, reversals and optional STK Push. Confirm bank charges and production onboarding for both. Official starting point: https://buni.kcbgroup.com/ and its official sandbox/documentation. No live endpoint, signature method, event field or SLA is specified here without bank contract. Do not reuse demo secrets. Start onboarding immediately and ship manual capability independently.

Channel config fields: ID, workspace, label, provider, PayBill/merchant code, receiving account ID, legal holder, active flag, effective dates, property/tenancy assignments, primary/fallback, allowed reference scheme, credential reference, callback identity/connection ID, last verified event, last successful statement import, status (not configured/sandbox/live/degraded/disabled), responsible reviewer. Tenant payment instructions reflect actual approved settings and effective dates; show only details required to pay. Changes require reauth and approval, then notification. Old reference aliases remain historical and must not auto-credit a new occupant. Support N channels, not hardcoded A/B. If payer must enter the receiving bank account number, do not substitute tenant code.

P0 structured reference scheme: `{account_prefix}#{building_code}{house_number}`. Prefix, separator template, explicit block-to-building code records and effective dates belong to the reviewed channel. House numbers are registered strings, preserving leading zeroes and supported internal punctuation. The shared collection-reference validator is separate from general identifier validation. Store imported statement evidence exactly as received; canonical comparison folds case only and keeps separators significant. A shared receiving-account key can be used across properties for duplicate checks. Proposed overrides and bulk migrations require an independent reviewer, a reason, a date-effective preview and revalidation at approval. Payment-reference matching only proposes a candidate; existing source checks, reviewer decisions and posting controls remain mandatory. See `docs/ACCEPTANCE_TESTS.md` (`REF-01` to `REF-26`).

### 6.2 Canonical payment workflow

1. Accept provider notification at authorized endpoint; authenticate according to the bank's actual specification, validate account and event schema; persist original event securely with event ID, timestamp and processing status. Reject invalid events and quarantine unexpected accounts. Respond as required by bank, after durable acceptance; no slow receipt generation in callback.
2. Worker normalizes event; verifies bank status/receiving account as required; records normalized receiving transaction with provider reference, date, amount, currency, channel, actual account, payer details when available and source event. Deduplicate by documented stable identity and scoped identifiers. Conflicting duplicates raise exception; do not silently merge equal amount/date.
3. Match only with strong evidence: a verified unique tenancy reference valid for transaction date and receiving channel, or verified transaction identity linked to a specific claim and tenancy under approved rules. Amount, payer name and phone only suggest candidates. Wrong channel, old reference, mismatch, cross-owner or multiple candidates require review. Auto-match feature enabled per channel only after representative bank data tested.
4. In one DB transaction create or locate canonical payment, validate allocations and post journals, snapshot receipt if linked and eligible, append audit and outbox. Verified unidentified funds go to suspense/unallocated liability, not income. Queue notification after commit. Keep receipt issued once; retries return same ID.
5. Compare against statement entries; link callback and statement evidence to same money movement. Track pending, cleared/reconciled and reversal states separately. A bank settlement of already collected funds is a transfer, not another rent payment. Bank fees recorded separately.

Proposed state models: provider event received → authenticated → normalized → processed / quarantined / retryable failure; claim submitted → awaiting verification → matched / rejected / disputed; transaction observed → verified / rejected → reconciled / reversed; payment verified-unallocated → partially allocated → fully allocated → reversed (partial reversals supported with remaining amount); receipt issued → corrected/voided through linked record. State transitions server-controlled; reason and actor required for manual corrections. Distinguish payment allocated from bank reconciliation completed. No receipt for mere claim.

### 6.3 Manual and statement-based workflow

Unified inbox filters: PayBill A/B, receiving account, date, amount, reference, allocated/unallocated, claim pending, duplicate, mismatch, reversal, non-rental, internal transfer, import batch and reviewer. Each transaction opens original evidence and candidate tenant records; show outstanding charges, history, exact reference, actual destination and proposed split. Operator may link existing claim, create a claim, allocate, split, defer with task, mark approved non-rental, or link transfer; never edit original provider facts. Record evidence and approval before posting. Search exact transaction code across all authorized channels.

Statement import: CSV/Excel mapping to bank-specific schema, preview row counts/debits/credits/opening and closing balances where available, parse errors, duplicates and candidate matches; store checksum, original file and source rows; allow corrected reimport without duplicate posting. PDF/portal-only statements use assisted entry with source evidence and reviewer, not unverified automatic OCR posting. If statement provides insufficient unique identity, queue for human review. Reconcile all shared-account rows including non-rental deposits and transfers, while restricting tenant/property views. Last reconciled timestamp and outstanding differences per receiving account. Manual entry includes tenancy/unknown, actual receiving method/account, amount, date, reference, payer, claimed/verified status, evidence, collector, reason, review assignee and allocations. Cash requires numbered acknowledgement, collector/custody and reviewer; subsequent bank deposit links to cash batch, not new income. Wallet payments verified against receiving history by authorized holder.

| Exception | Required resolution |
|---|---|
| Wrong family PayBill | Confirm received credit and tenancy, approve allocation while preserving actual destination; if different legal owners, record settlement obligation only after authorized acceptance |
| Invalid or former tenant reference | Review claim and lease history; never auto-credit current occupant |
| Spouse/employer pays | Link exact verified transaction to intended tenancy |
| Wrong external recipient | Claim/dispute and support; no received cash, no receipt or credit until funds actually received or explicit approved non-payment adjustment |
| Partial rent | Allocate part; retain unpaid remainder |
| Excess payment | Unapplied tenant credit or approved allocation; no negative bill |
| Multiple months/units | Explicit split with exact totals and proper owner scope |
| Duplicate callback/import | Link evidence; no duplicate payment, journal or receipt |
| Reversal/refund | Linked inverse postings and receipt correction; restore relevant balance; confirm external refund evidence |
| Family personal deposit | Classify non-rental with reason; don't credit tenants |
| Internal transfer | Link both sides and fees; never count as rent |
| API outage | Show stale status and fallback imports/manual verification; replay safely when restored |

Worked fixture: Tenant T1 owes KES 15,000 on PayBill A, pays KES 10,000 into family PayBill B. Verified bank credit is recorded on B, finance approves allocation to T1, remaining balance KES 5,000; receipt shows actual B. When statement repeats the same transaction, no extra receipt. If B belongs to another legal owner, record inter-owner payable/receivable as applicable; do not claim cash moved. If reversed in full, restore KES 15,000 balance and issue linked correction. Separate test: KES 20,000 rent + 1,400 water; verified receipts 18,000 + 6,000; 21,400 allocated and 2,600 credit. Separately identified 20,000 refundable deposit stays liability.

### 6.4 Integration operational requirements

Provider adapter contract (conceptual): validate/normalize notification, verify/query transaction where supported, import/fetch statement where supported, map external account, classify reversal, optional initiate collection. Unsupported capability explicit; no fabricated results. Configurable timeouts, retry with jitter/backoff, circuit breaker/dead-letter, health check per connection, replay by authorized operator with reason. Redact sensitive logs; separate sandbox/live environment. Alert on callback failure, repeated errors, unexplained differences and stale feeds. Bank-approved production callback tests for each channel required before declaring automation live. STK Push optional only after bank enablement; initiation is not payment success.

## 7. Tenant portal — complete end-to-end experience

Lightweight mobile web/PWA, no installation requirement. Invite tenant with secure expiring, single-use login/verification link or OTP; throttle requests, expire tokens, handle number change via verified process and support. Never place private balance data in a public URL. After login, bind to authorized tenancy; support multiple own tenancies with selector. Revoked/expired sessions return safe login flow. Portal home: amount currently due, historical arrears, due date, paid/credit/deposit distinctions, disputed amount and verification timestamp. Clear payment instructions for assigned property: exact approved PayBill/account/reference, copy actions, warnings against sending to unauthorized destinations. Optional pay-now only when tested.

Bills list and detail: period, charge breakdown, due, issued PDF and live outstanding balance (distinct). Receipt list/detail: verified payment, allocation, actual channel, date, document ID, A4 download/share, print, correction status. Statement: chronological charges, verified payments, adjustments, credits and running balance; filter and download. Report payment: channel used, reference, amount, date, payer if necessary, optional evidence; show pending status and case reference, notify finance, then update outcome. Cannot self-mark paid. Report maintenance: category, location, urgency, description, photos, safe access preference/contact; show request ID, status, updates and tenant confirmation. Messages: tenant-to-management thread, announcements, notifications, contact info, language, help. Tenant can dispute charge/receipt without altering ledger. SMS and printed alternatives for non-smartphone tenants; do not require app adoption to pay rent. Avoid exposing sensitive information on lock-screen push.

## 8. Caretaker workspace — operations, checklists and expense requests

Caretaker signs in, sees only assigned buildings/units and actionable tasks. Home includes overdue checklists, today's visits, open repairs, pending meter readings, expense request decisions, announcements and sync state. Provide limited contact/occupancy data needed for assignment; hide global arrears and bank feeds unless narrowly granted. Field/caretaker can capture claims and cash acknowledgement if explicitly authorized, never verify money or issue financial receipts by default.

### 8.1 Checklist engine

Reusable templates with version, property/category, recurrence, due window, assigned role, required items, evidence requirements, severity, escalation and review policy. Example templates (client to customize): daily building walk (entrances, corridors, lighting, water leaks, waste, shared toilets, security issues); weekly cleaning and maintenance (drainage, stairwells, common areas, locks, pumps); monthly meter/condition inspection; move-in/move-out condition; incident/safety checks. These are operational observations, not professional safety certification. Critical hazards escalate to management and qualified help; avoid unsafe caretaker repairs.

Scheduler creates one run per template/property/window with unique key. Item states not started/pass/fail/not applicable with reason; capture note, photo, reading and server/client time. Failed item can create linked maintenance request or urgent escalation without duplicate work orders. Run states scheduled/in progress/submitted/needs correction/approved/overdue/skipped with authorized reason. Version snapshots preserve old checklist wording. Reviewer approves or returns items; recurrence continues independently. Report completion rate, overdue runs, repeat issues and time to resolution. Offline completion is local draft until server acknowledges. Allow partial save and resume; no false completion on upload failure.

### 8.2 Maintenance and inspections

Request sources: tenant portal, caretaker, family, failed checklist item. Capture property/unit, category, urgency, description, evidence, requester, assigned caretaker/contractor, target date, estimates, approvals, visit history and communications. State: reported → triaged → assigned → scheduled → in progress → resolved → closed, with on-hold/cancelled/reopened branches. High-risk flags notify management promptly; show emergency contact route and clarify portal is not emergency response. Contractor directory and quotes; no automatic purchase/payment. Resolution requires work notes, completion evidence where appropriate and reviewer/tenant confirmation policy. Link expense requests and actual expenses separately. Inspection templates include condition and meter readings; preserve previous reports and track recurring faults.

### 8.3 Expense request and approval

Caretaker submits request with property/unit, category, linked work order/checklist, reason, estimated amount, supplier, quotation/photo, urgency and requested date. State: draft → submitted → under review → approved/rejected/returned → incurred → verified/posted → settled or cancelled. Approval is spending authorization, not expenditure or cash outflow. Capture approved amount, approver, conditions and expiry. Over-budget changes require new approval; cannot silently exceed. Caretaker uploads invoice/receipt and actual amount after work; finance verifies evidence and posts actual expense once, then records external payment/settlement and reference if applicable. Partial payments and outstanding supplier balances tracked if needed. Do not trigger automatic outgoing bank payment. Requester sees reason/decision and may resubmit a revision. Owner dashboard shows pending approvals, approved commitments, actual expenses and outstanding supplier obligations separately. Budget thresholds configurable, default no self-approval. All transitions audit and alert relevant parties.

### 8.4 Field visits and readings

Property/floor/unit explorer with paid/partial/overdue/review and occupancy labels only for permitted users. Log visit date, operator, contact outcome, promise, maintenance note, next follow-up and evidence. Permit draft data capture offline; financial changes server-only. Meter reading captures previous/current, unit, meter ID, reading date/photo, rollover/replacement flag and reason; validate non-negative consumption, implausible jumps and duplicate period. Finance reviews billable readings/rates and generates utility charges in preview, not from unapproved data. Support flat-rate utilities. No assumptions about client's actual water/electricity rules.

## 9. Print and document service — A4 and 80mm

One canonical immutable issued document snapshot, one stable human-readable receipt number per verified payment under receipt policy (including split allocations). Use server-generated ID and transactional sequence per business/legal issuer as agreed. Keep payment date and issue date distinct. Include issuer/business contacts, tenant name, property/unit, receipt number, issue date, amount/currency, actual payment method/channel, masked reference where appropriate, allocation breakdown by charge/period, credit and balance after issuance, optional verification QR with opaque access-controlled link. Reprints preserve number and original snapshot; show COPY/REPRINT with separate print log, not new receipt. Corrected documents link original and replacement/void status; never silently overwrite. Rent bill, receipt, statement and tax invoice are distinct records. Confirm accountant/KRA requirements for eTIMS, tax treatment and legal issuer; don't present internal receipt as official tax invoice without approved integration.

A4: portrait 210×297mm, print-safe margins, header/footer, page numbers, repeated table headers, multi-page overflow, monochrome legibility, PDF downloadable and printable. 80mm: true paper width 80mm, configurable printable width based on printer (often narrower than roll), variable height, high-contrast black on white, wrapped long names/references, compact columns, no clipping, no unnecessary margins, QR only after scanning test. CSS print layout/PDF must be tested at actual printer scale (100%, no fit-to-page distortion); use configurable margins/cutter behavior. Same verified data for both formats, not independently recomputed financial values. Support A4 printer and 80mm via browser print dialogue with appropriate paper settings. Optional local print bridge/ESC-POS after device compatibility and security review; no universal direct/silent PWA printing promise. Bluetooth/USB behavior depends on browser/OS/hardware; record supported device matrix. Print request status distinguishes requested/rendered/dialog opened vs confirmed by supported printer feedback; cannot claim printed solely from opening dialog. Retry print, no new receipt. Download/share fallback if printer unavailable. Print bills, receipts, tenant statements, arrears summaries, checklists and reports as appropriate; A4 default for multi-page reports. Test long names, 10+ allocations, Unicode/Kiswahili, QR scan, paper cutter and reprint. Do not cache private PDFs in service worker.

## 10. Working alerts, automation and internal communications

Use durable notification records plus a transactional outbox. Domain events generated only after successful commit; job worker claims records atomically, retries with backoff, deduplicates by event/recipient/channel/template version and logs delivery state. In-app notification inbox is the authoritative alert history: unread/read, severity, action route, linked entity, date, actor, assignment, acknowledgement and dismissal. Support preferences, quiet hours in Nairobi time, digest and mandatory operational alerts where authorized. Push via service worker and permission prompt initiated by user; subscription per device, unsubscribe and remove expired endpoints. No dependence on push for essential actions; SMS and in-app fallback. SMS provider interface supports real submission and delivery reports when available, sender ID approval, template version, destination, segment count, cost estimate, provider message ID, status and failure reason. Separate queued/submitted/delivered/failed/unknown. Never label submitted as delivered. Retry transient failures with deduplication; permanent errors create task. Redact PII and never expose bank credentials. Peperusha-compatible adapter is proposed; reuse existing supported SMS infrastructure after verification, not a requirement for launch.

| Trigger | Recipient | Action and condition |
|---|---|---|
| Approved bill issued | Tenant | SMS or portal link; once per bill |
| Due date approaching | Tenant | Configurable 3 days before by default; recompute eligible balance before send |
| Due date / grace expiry | Tenant | Reminder for unpaid eligible amount only |
| Verified allocation | Tenant, assigned finance | Receipt link and updated balance; one event per eligible receipt |
| Partial payment | Tenant | Updated outstanding amount, never original full amount |
| New claim/dispute | Finance | Review task and alert; hold affected reminders pending decision |
| Unknown/wrong-channel payment | Finance | Reconciliation exception with action link |
| Callback failures/stale feed | Authorized finance/owner | Degraded status and fallback instructions |
| Promise due or broken | Assigned operator | Follow-up task; recheck fulfilled amount |
| Checklist upcoming/overdue | Caretaker, supervisor | Due task and escalation per rule |
| Failed critical item | Manager | Immediate high-priority alert, linked maintenance case |
| Repair assigned or changed | Caretaker/tenant as appropriate | Status and next action; no private internal comments to tenant |
| Expense request submitted | Approver | Approval task |
| Expense approved/returned/rejected | Requester | Decision, permitted details and reason |
| Lease expiry | Management and tenant where configured | Renewal review; no automatic legal notice |
| Monthly close ready/approved | Owner/accountant | Review request / published report |
| Provider delivery failed | Operator | Retry or alternative channel task |

Reminder scheduler must re-read charges, allocations, disputed amounts, payment claims, lease status, notification preferences and template just before dispatch; cancel stale queued reminders and limit repeat frequency. Pending claim pauses only amount under review, with deadline and reviewer escalation. Race between payment and dispatch cannot be entirely undone after provider submission; record send time and calculation cutoff, minimize race with final check. Templates in English and Kiswahili, preview with real scoped variables, approved templates and test recipients. Bulk announcements select property/tenant segment, preview recipients, confirm and audit; avoid exposing recipient numbers to other tenants. No unnecessary promotional texts. Internal threads linked to properties/tenants/payments/tasks/maintenance; participants and mentions scoped, attachments private; separate internal notes from tenant-visible messages. Task records include priority, due, assigned user, linked entity, status, history, completion evidence. Escalation creates tasks idempotently. Alerts must open the exact actionable record or show safe archived/forbidden state.

## 11. Installable PWA and offline operation

Serve HTTPS; manifest with unique app ID, name/short name, start URL/scope, display standalone, theme/background colors, 192/512 icons including maskable asset. Provide install guidance appropriate to browser/platform; show install action only when supported, otherwise explain manual install. Tenant portal works in ordinary browser. Service worker versioned shell/static assets, offline fallback and update prompt; do not cache authenticated API responses, bank statements, PII-heavy pages or private PDFs through shared Cache Storage. Consider minimal authorized field draft data in per-user IndexedDB, explicit device privacy settings, purge on logout/account change, expiration and minimize identity data. Device revocation cannot remotely erase a disconnected device; block sync once server sees revocation and limit offline retention. Avoid storing tokens in localStorage; use secure session design. Do not promise background sync or push on all platforms; foreground sync is mandatory.

Offline supported: new census draft, visit note, checklist response, maintenance report, expense request draft, meter reading draft, pending evidence uploads. Draft record includes local UUID, user/workspace/property, schema version, client time, base server revision and idempotency key. Queue states draft/queued/syncing/synced/failed/conflict; display pending count, retry and safe discard. On reconnect or explicit sync, reauthenticate and revalidate permissions, server validation and version; replay same mutation ID to avoid duplicates. Upload evidence in resumable/retryable stages; do not mark checklist complete until required attachments accepted. Merge nonconflicting fields where safe, surface collisions (e.g. unit already registered, changed assignment) for human review, never silently overwrite. Financial posting, approval, lease finalization, verified receipt issuance and current authoritative balance require online server. If offline, show last-known timestamp for any permitted retained summary and prominent stale warning, not an apparently current ledger. No offline financial record represented as final. Test Android low-memory/mobile data, desktop Chrome/Edge and iOS Safari home-screen behavior on actual supported devices. Responsive width 360px and wider; fast initial shell, lazy-load heavy reports, compress photos, paginate records. Proposed targets p95 ordinary API reads under 1s on representative load (excluding upstream calls), meaningful first render within 3s on agreed test device/network; establish measurable baseline rather than claim compliance.

## 12. Management dashboard and reporting

Use query-backed metrics, not hardcoded cards. Portfolio and property filters, legal-owner scope, explicit period and as-of timestamp. Show expected rent (issued current-period rent charges net approved adjustments), current-period rent collected (allocations to those charges), current unpaid (not necessarily overdue), arrears (due unpaid by cutoff), historical arrears recovery separately, cash actually received by account/channel (may include deposit/advance/unallocated/non-rental), occupancy (active occupied rentable units / rentable units, denominator documented), vacancy asking-rent potential, actual operating expenses, approved commitments, operating cash surplus (classified operating receipts minus operating cash expenses), deposits and credits liability, unknown funds, maintenance backlog and overdue tasks. Do not label cash surplus as accounting profit or use cash received as rent allocated. Charts: collections by property and channel, monthly comparable trends (label MTD), arrears aging, unit occupancy, expenses categories, maintenance turnaround and checklist completion. Each KPI drills down to underlying filtered records. Reconciled periods use locked snapshot; later corrections through authorized adjustment or reopen with reason/version. CSV/XLSX exports with safe escaping of formula-like strings, A4 PDF and print. Report figures and filters match query, export and published snapshot; export job handles large reports. Account scope and sensitive fields enforced server-side.

Required reports: rent roll, tenant statement, arrears aging and promises, channel collection report, unallocated/claims register, bank reconciliation, receipts register, property income/expense, deposit and credits register, vacancy/occupancy, maintenance/caretaker performance, expense requests and actual spend, annual accountant export, monthly close. Monthly close checklist: verify all accounts and balances, classify transfers/fees/non-rental, resolve or explicitly carry forward identified exceptions with reason, reconcile charge and payment allocations, deposits and credits, check expense evidence, publish versioned report and lock period. Target zero unexplained differences; explained outstanding bank items are listed separately. A new billing month does not erase previous debt. No agency remittance/commission screens in v1; if legal owners differ, report cross-owner amounts separately and record approved externally performed settlements.

## 13. Architecture, database and API contracts

Proposed modular monolith: React/TypeScript web app, Node.js/TypeScript API, PostgreSQL, durable background worker, private object/file storage and modular adapters. Verify existing repository stack before adopting framework/library versions. One deployed workspace initially, still include workspace ID in all domain rows and server scopes. Modules: auth/authorization, portfolio, tenancy, billing, ledger, payment/reconciliation, operations, documents, notifications, reporting, audit and help. Modules expose explicit service contracts; ledger changes through financial posting service only. Database transaction boundaries cover payment+allocation+journal+receipt snapshot+outbox; after commit workers render PDFs/send notifications. No microservices needed. Example repository organization (adapt, not duplicate): `apps/web`, `apps/api`, `apps/worker`, `packages/domain`, `packages/ui`, `packages/contracts`, `db/migrations`, `tests`, `docs`, `infra`.

### 13.1 Logical data model

| Domain | Entities and essential links |
|---|---|
| Identity | workspaces, users, memberships, roles, permissions, property_assignments, sessions, invitations |
| Portfolio | legal_owners, properties, blocks, floors, units, unit_status_history, ownership_history |
| Tenancy | tenants, tenant_contacts, leases, lease_terms, documents, move_in_out_records, opening_balance_reviews |
| Billing | billing_rules, billing_runs, bills, bill_lines/charges, adjustments, utility_rates, meters, meter_readings |
| Payments | receiving_accounts, payment_channels, channel_assignments, provider_connections, provider_events, bank_transactions, import_batches, import_rows, payment_claims, payments, payment_allocations, reconciliation_sessions, reconciliation_exceptions, transfers, reversals |
| Finance | chart_of_accounts, journal_batches, journal_lines, deposit_balances derived from ledger, expense_requests, expenses, supplier_settlements, close_periods, close_snapshots |
| Operations | checklist_templates, template_versions, checklist_runs, checklist_responses, inspections, maintenance_requests, work_orders, contractors, visits, payment_promises, disputes, tasks |
| Documents | document_snapshots, receipts, document_numbers, generated_files, print_events, attachments |
| Communications | notification_events, notifications, outbox_jobs, delivery_attempts, templates, push_subscriptions, threads, messages, preferences |
| Governance | audit_logs, idempotency_records, integration_health, settings_versions, help_articles, sync_mutations |

Each business row includes stable ID, workspace ID, timestamps, creator where relevant, revision and lifecycle state. Financial/operational links use foreign keys and uniqueness constraints with workspace protection. Avoid nullable scope gaps; use DB constraints and transactions for journal balance, allocation limits, active lease exclusivity and unique scheduled runs. Legal owner and currency explicit on financial records. Index workspace/property/tenancy, due date, provider reference, transaction date, status, assignee and notification due time; paginate. Immutable audit event actor, action, entity, reason, safe before/after summary, correlation ID, timestamp; no secrets. Restrict raw bank event access. Financial balance calculated from authoritative records, not editable fields; caches/projections rebuildable and reconciled. Data retention and deletion policies distinguish financial obligations and sensitive documents. Migrations versioned, reversible where safe, with tested forward-fix/restore for destructive changes.

### 13.2 API surface (proposed, not existing endpoints)

Version under `/api/v1`; validated request and response DTOs shared with UI; typed errors (`code`, `message`, field errors, request ID); pagination, filters, server authorization; use idempotency headers for mutations and optimistic version checks (`409` on conflict). Async jobs return job ID/status; never imply completion on enqueue.

| Endpoint group | Operations |
|---|---|
| `/auth`, `/me`, `/memberships` | login, MFA, recovery, invite, revoke, preferences |
| `/properties`, `/units`, `/tenants`, `/leases` | list/create/update, census import, move-in/out, term changes |
| `/billing/runs`, `/bills`, `/adjustments` | preview, approve, issue, view, correction |
| `/payment-channels`, `/receiving-accounts` | configuration, validation, health, assignment |
| `/integrations/kcb/...` | bank-approved callback routes only; authenticate per contract, store events |
| `/payments`, `/payment-claims`, `/reconciliation` | review, verify, match, split, allocate, reject, reverse, transfer |
| `/statement-imports` | upload, parse, preview, commit, status, errors |
| `/checklists`, `/inspections`, `/maintenance`, `/meter-readings` | schedule, submit, assign, review, resolve |
| `/expense-requests`, `/expenses` | submit, review, approve, post, settle |
| `/receipts`, `/documents`, `/prints` | authorized snapshot render, A4/80mm, reprint log |
| `/reports`, `/close-periods` | filters, drilldowns, exports, approve, reopen with reason |
| `/notifications`, `/messages`, `/tasks` | inbox, read, assign, reply, preference, delivery status |
| `/tenant/...`, `/caretaker/...` | scoped self-service endpoints; never trust client-submitted tenant/role scope |
| `/sync/mutations` | authorized idempotent draft sync with revision conflicts |
| `/health`, `/ready` | minimal operational probes; detailed diagnostics restricted |

OpenAPI contract and migration SQL must be generated/maintained alongside actual implementation; this logical contract is not a bank API specification. Use signed or authenticated private file URLs with expiry; validate file type/size, scan or quarantine uploads, prevent path traversal. Reports and background jobs carry explicit scopes and recheck access before returning data.

## 14. Security, privacy and reliability

Threat model: unauthorized tenant cross-access, former caretaker access, shared credentials, fraudulent callback, duplicate posting, account-destination tampering, malicious uploads, export leakage, offline device loss, notification spoofing. Secure password hashing, rate limits and lockout strategy, MFA for finance/admin, short-lived sessions and revocation, CSRF protection for cookie sessions, safe CORS, CSP and HTTPS, dependency and secret scans. Authorization tests for every sensitive route, report and file. MFA/re-auth for changes to payment instructions, refunds and permission grants. Mask bank numbers and references where not required; use least privilege. Restrict provider credentials and raw payloads, encrypted backups and storage as appropriate. Keep development/staging/production databases and secrets separate. No real tenant data in public demos or test fixtures. Confirm Kenyan data protection registration obligations, lawful handling, notices, retention, processor agreement and incident procedure with client/adviser; confirm rental tax/eTIMS and legal notice requirements before enabling related features. This spec does not certify compliance. No automatic evictions, penalties or adverse decisions without approved policies and review.

Deploy with Docker/Nginx or existing supported infrastructure, HTTPS renewal, separate API/worker health, structured redacted logging and correlation IDs, monitoring for job backlog, bank feed health, failed SMS, DB storage, errors and backup status. Use database migrations with backup and rollback rehearsal. Proposed recovery targets RPO 24h maximum with more frequent financial DB backups/PITR where feasible, RTO 4h; confirm client requirements and prove restore before go-live. Automated encrypted off-site backups, retention policy and quarterly restore drill; include files and database in consistent recovery plan. Document provider outage, failed migration, payment replay, account change and data export runbooks. Use feature flags to disable broken automation while keeping manual finance operational. Never disable client access to records as a collection mechanism. Contractually define support, export/handover, hosting, ownership and termination arrangements.

## 15. Migration, onboarding and rollout

Obtain client-approved property/unit list, occupants, contacts, leases, rent rates/due dates, payment arrangements, both PayBills/account holders and statements (ideally 3–6 months), receipts/notebooks, historical arrears/deposits/credits, utility rules, expenses, caretaker assignments and family permissions. Use secure transfer, redact unrelated personal data, no bank passwords/OTPs in chat. Inventory all sources, assign each imported row provenance and status. Photograph/scan only necessary pages; human verify handwritten records. Opening balance report per tenancy with evidence/confidence/disputed amount and reviewer; never assume missing record means unpaid. Use approved opening-balance journal at agreed cutoff; preserve original historical receipts, avoid duplicating them. Plan in-flight payments after cutoff, record one issuer for bills/receipts/SMS during parallel run; replay and verify before switching. For shared accounts, reconcile full receiving account even if field rollout begins with one building. Pilot one representative building across both channels if feasible; otherwise include sufficient properties to test both. Historical month rehearsal, user acceptance, training, live low-value payments with authorized holders, parallel run, signed opening balances and go-live. Preserve access to records and export on exit.

Training: owner dashboard and close, finance reconciliation and reversal, son/field census and follow-up, caretaker checklist and expense request, tenant payment instructions and claim submission. Contextual help tied to routes and states, role-specific onboarding checklist, search and bilingual quick guides where practical; include real screenshots only from verified app, explain what to do when sync/bank/SMS fails. Help content versioned with release and support contact configured. Borrow proven patterns from existing HOUZEY help and other portfolio systems only after code/license audit.

## 16. Commercial positioning and measurement

Founding customer, dedicated installation, assisted onboarding service. Earlier proposed pricing: implementation KES 35,000–60,000; census/digitization KES 10,000–30,000; ongoing hosting/support KES 3,000–7,500/month; banking/SMS costs separate. Not a quote or market-validated rate; scope and actual support effort determine commercial terms. Track support hours, baseline rent verification time, physical follow-ups, receipt writing, close duration, occupancy coverage, match accuracy, disputed balances and client satisfaction. Targets: 100% properties/units registered, 100% active tenants accounted for, both channels tracked, zero duplicate financial postings, zero unexplained reconciliation differences, >=90% auto-match of eligible strongly referenced payments (subject to data quality), 70% reduction in verification time and 50% reduction in close time as aspirational measurable pilot targets, two independently completed monthly closes. Do not claim increased earnings from merely faster collections; compare comparable periods and explain confounders. Obtain consent before publishing anonymized case study. No SaaS launch until core workflows proven with paying customer.

## 17. Decisions and open questions

Decisions proposed here: modular monolith, existing stack reuse subject to audit, dedicated deployment with workspace scoping, PWA rather than native apps, manual-first finance, no automated outgoing payments, default oldest eligible charge allocation, maker/checker approvals, optional push, SMS fallback, dual-format receipts with browser printing baseline, legal-owner segregation. Exact UI route names, framework versions, printer bridge, provider vendors, checklist cadence, reminder schedule and recovery targets require validation. Unknowns: actual family size and property count, legal ownership and bank holder mapping, both PayBill product types and actual reference formats, KCB API approval and charges, statement sample formats and event IDs, hardware/OS printer matrix, approved SMS sender, historic balance quality, utility rates, approval thresholds, tax/eTIMS treatment, support contract and deployment environment. Track each in backlog with owner and evidence. No external dependency should block building an honest manual-first workflow. No implementation or live verification has been performed in this documentation task.
