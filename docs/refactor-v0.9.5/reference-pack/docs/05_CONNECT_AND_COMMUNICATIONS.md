# 05 | Connect: audience messaging and communication operations

## Current baseline and scope

`communications.jsx` has an internal team Inbox and Notices composer, which selects one tenancy, language and template. `notice-draft` creates a UUID delivery; `notice-send` accepts draft/failed only, records attempts, resolves active authorised tenant subjects and emits a portal alert. Existing Web Push infrastructure includes device subscription, provider config, service worker and opaque notification ID routing. The current overdue reminder command checks original due date, undisputed amount, exact requested amount, same bill/day uniqueness, active portal recipients and book version. Preserve these protections. The repeated messages in the supplied screenshots were intentional manual test sends, not evidence of a duplicate bug. Bulk notices, bulk read, campaign tracking, upcoming reminders, scheduling and external SMS are proposed extensions, not verified features.

## Communication centre information architecture

| Section | Function |
|---|---|
| Team inbox | Preserve private staff threads, reply and read state |
| Tenant notices | Individual notices, delivered history, safe retry |
| Broadcasts | New audience-based private delivery, drafts and review |
| Templates | English/Kiswahili variants, version, variable validation |
| Scheduled messages | Future persistent dispatch; only enabled when worker verified |
| Automated reminders | Configurable event/cadence policies and eligibility guards |
| Delivery history | Per-recipient and per-channel outcomes, timestamps, audit |
| Failed deliveries | Retry eligible failures without sending successes again |
| Communication analytics | Intended, eligible, excluded, portal delivered, push attempts, read |
| Settings | Permissions, channels, locale preferences, policies and device settings |

A broadcast is not a group chat. Each tenant receives an individual private notice; they cannot see other recipients, contact details or balances. Keep direct tenant support replies separate if authorised and actually supported. Do not create fake contact management routes. Team threads remain private. Sensitive financial information should be visible only after authenticated portal access; push text remains generic.

## Audience builder and composer workflow

1. Pick authorised property or portfolio, only when all selected properties have applicable permission. Filter by active tenancy, floor/block/unit, selected individuals, due soon, due today, overdue, outstanding, under review, lease expiry, maintenance/inspection impact, or all active tenants. Exclude former tenants from ordinary communications unless a relevant authorised historical notice is explicitly intended. Search name/unit/reference. Show tenancy and unique recipient-account counts separately. Select visible results, select all matching with explicit count, remove selected, clear all, and show selected records even when filtered out. Preserve stable IDs, not list indices.
2. Select category: general announcement, inspection, utility disruption, maintenance, financial reminder, lease renewal or other supported template. Financial reminders use a distinct server-guarded path. A general notice template containing a balance variable must not bypass financial eligibility. Default to recipient communication language or explicit language choice; keep interface language separate. Provide preview in both languages where configured. Validate template variables against an allowlist and escape content; no arbitrary HTML or executable interpolation. Missing variables must block affected messages or use approved safe fallback.
3. Write subject/body within current validated limits (120/1000 characters for existing individual notices unless changed deliberately). Template examples: inspection date/window and contact; water outage expected timing; rent reminder with authorised balance and due date; lease renewal link. Avoid coercive tone and unnecessary personal details. Do not send a notice claiming inspection date if unknown; use explicit contact instruction or require date when relevant. Preview each recipient's rendered message, safe push preview and locale.
4. Choose channel capabilities. Portal is current baseline, push is existing device subscription channel but only when configured/eligible; explicitly model whether push is automatic with portal alerts or independently selectable before offering toggles. SMS must remain disabled/hidden until approved provider, sender, credits, routing and delivery reports exist. Scheduling only when durable job infrastructure, time zone and retry policy verified. Show channel availability and failures accurately. No simulated send success.
5. Preview scope, tenancy count, account count, eligible/excluded count with reasons, exact text examples, estimated cost only if verified pricing/channel configured, and potential duplicate warning. Confirm intent with clear count. Server revalidates role, tenancy access, financial state and recipient eligibility immediately before send; if meaningful changes, return updated preview or skip stale recipients with reasons. Never silently expand recipients after confirmation.
6. Send through server batch command, not uncontrolled client loop. Persist campaign/recipient records and idempotency. Display progress based on actual durable outcomes; partial completion is valid, never treat all as successful when some fail. Retry only failed eligible channel/recipient work. Exports are permission-scoped and contain minimum necessary data. Audit who selected, previewed, confirmed, dispatched, retried and cancelled, with timestamps and version.

### Illustrative private message templates

General notice EN: “Hello {{tenant_name}}, water supply to {{property_name}} is expected to be interrupted on {{date}} from {{start_time}} to {{end_time}}. Please contact the property team if you need assistance.” SW example: “Habari {{tenant_name}}, huduma ya maji katika {{property_name}} inatarajiwa kukatizwa tarehe {{date}} kuanzia {{start_time}} hadi {{end_time}}. Wasiliana na timu ya jengo kwa msaada.” Review translations with fluent users.

Financial reminder EN: “Hello {{tenant_name}}, your eligible outstanding rent balance is {{balance}} as of {{as_of}}. The bill is due on {{due_date}}. Check your current verified balance and payment instructions in HOUZEY.” SW: “Habari {{tenant_name}}, salio la kodi linalostahili kulipwa ni {{balance}} kufikia {{as_of}}. Tarehe ya mwisho ni {{due_date}}. Angalia salio lililothibitishwa na maelekezo ya malipo katika HOUZEY.” For overdue use explicitly overdue variant and original due date. Never insert full bank or personal details into external notifications unless authorised and necessary.

Allowed variable candidates: tenant_name, unit, property_name, bill_reference, balance, due_date, as_of, period, date, start_time, end_time, approved collection reference, secure portal route. Define type and permission for each; do not allow financial variables in arbitrary general broadcasts. No arbitrary URL injection. In push payload use generic title and opaque authorised target ID, not sensitive body or balance.

### Example audience preview (fictional)

| Tenancy | Status | Decision for due/overdue rent message |
|---|---|---|
| 101 | KSh 5,000 outstanding; due in 3 days | Eligible if rule permits and no holds |
| 102 | Settled | Excluded, paid |
| 103 | KSh 15,000; 4 days overdue | Eligible if no dispute/claim hold |
| 201 | KSh 12,000; due in 2 days | Eligible if upcoming policy permits |
| 202 | KSh 15,000; open claim under review | Hold affected amount; server decides eligibility |
| 203 | No active portal account | Excluded for portal; do not pretend delivered |

Example preview: six selected tenancies, three eligible under stated policy, three excluded. A payment verified after preview must remove the settled tenant from the reminder or force re-preview. Do not reuse stale personalised amount. General water outage announcements are not filtered by rent balance; use correct category and access.

## Proposed persistence and command design

Adapt to the existing SQLite property operations model and transactional command pattern after source audit. Do not add a competing database or migrate financial tables just to support UI. The table names below describe logical entities, not a final schema. Prefer forward migration and tests; preserve existing UUID deliveries and alert routes.

| Entity | Essential fields and constraints |
|---|---|
| Broadcast/campaign | id, creator subject, authorised scopes, category, template/version, title/body, locales, created/updated, status, idempotency key, preview snapshot |
| Audience snapshot | campaign ID, tenancy ID, property ID, selection rule, recipient account IDs resolved at dispatch, preview revision, exclusions and reason |
| Recipient delivery | campaign ID, property, tenancy, individual notice ID, rendered text/version, eligible amount/as-of if financial, state; unique intended delivery identity |
| Channel attempt | delivery/recipient account, channel, attempt ID, status, provider reference if actual, times, safe error, next retry, unique attempt/idempotency identity |
| Reminder policy | property/workspace, trigger offset, grace, language/template, channels, enabled, approval, rate limits, version |
| Job/outbox | durable event ID, due time UTC plus source Kenya local intent, state, lock/lease, attempts, retry time, cancellation |
| Audit event | actor, action, scope, IDs, counts, outcome, reason, timestamp; no unnecessary private body/credentials |

Suggested server command boundaries (proposed names only): audience-preview, broadcast-draft, broadcast-review, broadcast-dispatch, broadcast-status, broadcast-retry, broadcast-cancel, alerts-mark-read, alerts-mark-all-read, reminder-policy-save. Existing notice-draft/send, arrears-remind and push subscription routes remain compatible. Preview returns scoped snapshot, exclusions, counts, revisions and preview token; dispatch accepts token/idempotency key plus confirmation, never trusts raw client-provided amounts or recipient authority. Re-resolve each recipient; ensure separate IDs across properties even when unit labels collide. Bound batch size, paginate recipient status, rate-limit and guard concurrency. Use per-property transactional batches or per-recipient transactions with durable aggregate status; if interrupted, resume idempotently. Never report atomic all-or-nothing delivery if external channel failures can occur. Avoid duplicate notices/alerts/push when a retry repeats the same operation. Distinguish multiple authorised accounts on one tenancy from one account with multiple tenancies; one notice per intended tenancy and appropriate alert per subject, without exposing other tenants. Define whether multiple bills are separate notices or consolidated with explicit policy; preserve bill-level idempotency and audit.

### States and delivery accounting

Campaign: draft -> previewed -> queued -> dispatching -> complete / partial / failed / cancelled; use derived counts with precise denominator. Recipient: excluded / eligible / pending / portal-delivered / failed / skipped-after-revalidation; read status independent and timestamped where implemented. Channel: not configured / not eligible / queued / provider accepted / failed / retrying; only claim device delivered/read if the transport supplies trustworthy evidence. A Web Push provider acceptance does not prove that the user saw the notification. Server alert read is not SMS delivery. Cancellation stops unstarted work; cannot unsend an already delivered notice. Retry must not create a new successful portal notice. Record failure reasons visible to authorised staff, no provider secret or raw private data in logs.

Campaign example: 42 intended eligible recipients, 38 delivered in portal, four failed; of 38 delivered, 29 read and nine unread. Display 29/42, 9/42, 4/42 as mutually exclusive bars; do not add read to delivered as another category. Separately show unique accounts, eligible/excluded counts, and channel attempts. Report denominator and timestamps.

## Automated reminder policies

| Trigger | Action and guard |
|---|---|
| Bill issued | Real bill notification once per issuance event |
| 7 days before due | Optional friendly reminder; proposed configurable |
| 3 days before due | Upcoming reminder; current overdue-only command must be extended safely |
| Due date | Current eligible outstanding balance; not already paid |
| Grace period expires | Overdue reminder; original due date unchanged |
| Partial verified payment | Current verified balance confirmation, not a duplicate demand |
| Full verified payment | Official receipt link and settled confirmation |
| Payment reported | Acknowledge claim only; no receipt or balance change |
| Repair updated | Notify affected tenant with tenant-visible status only |
| Lease approaching expiry | Relevant authorised renewal reminder |

Policies are not active until configured and verified. Use Africa/Nairobi calendar triggers; avoid repeatedly sending after worker restart or schedule change. Uniqueness by property + bill + rule/event + intended date + recipient/channel as appropriate. Preserve existing same-day overdue reminder guard, exact amount and book revision. Verify pending claims/disputes under approved policy; suppress affected amounts without hiding true outstanding ledger. Recheck actual balance and access immediately before dispatch. Respect quiet hours and rate limits where configured, no unsupported legal assumptions; consider consent/preferences and operational necessity before external messaging. Retain intentional distinct notices even when text identical; warn on likely accidental duplicates, never dedupe by text alone. A test mode should use isolated fixtures or explicit test recipient, not bulk real tenant traffic. Future Peperusha SMS adapter may reuse these durable message and delivery contracts; integration is not a release dependency for portal notices.

## Connect component pack

| Component | Contract |
|---|---|
| AudienceBuilder, RecipientFilter | authorised scopes, rule, search, result count, stable filters |
| TenantMultiSelect | selected IDs, select visible/all, summary, no hidden selection ambiguity |
| MessageComposer | category, locale, subject/body, field limits, draft, validation |
| TemplatePicker, VariableInserter | versioned template, allowed variable metadata, rendered preview |
| ChannelSelector | channel capabilities, eligibility, effective selection, cost if known |
| MessagePreview, BroadcastReview | snapshot, samples, exclusion reasons, confirm/revalidate |
| DeliveryTracker, CampaignCard | actual campaign counts, statuses, timestamps and links |
| RetryQueue | failed eligible items, retry action and idempotent results |
| ReminderPolicyEditor | approved rules, offset, grace, channels, language, active state, preview |

All components support loading, empty, partial failure, error, permission and offline states. Sending requires connectivity and authoritative server confirmation. Do not persist private recipient financial details in general browser storage. Audit both individual and bulk workflows and retain actual delivery records.
