---
title: HOUZEY ERP | Experience, Insights & Connect
subtitle: Comprehensive refactor specification and developer roadmap
date: 3 December 2026
---

<div class="cover">
<div class="eyebrow">HOUZEY / OWNER-OPERATOR EDITION</div>
<div class="cover-title">Experience.<br>Insights.<br>Connect.</div>
<div class="cover-sub">Comprehensive refactor specification<br>and developer roadmap</div>
<div class="cover-meta">Proposed v0.9.5 · 03 December 2026<br>Baseline v0.9.4 · main / 87b5687<br>Approved UX direction + proposed extensions</div>
</div>

<div class="contents">

# Contents

01. Mandate, evidence and baseline
02. Application shell and interaction contract
03. Screen inventory, workflows and shared components
04. Analytics, data visualisation and due-date intelligence
05. Audience messaging and communication operations
06. Delivery roadmap, acceptance and release gates
07. Visual reference and implementation examples
08. Codex developer handoff

**Reading guide:** The source audit is pinned to the inspected commit. All designs and implementation contracts are proposals unless labelled as observed source or approved direction. The companion archive contains the modular Markdown, prior brief, SVG studies, fictional fixture data and acceptance tracker. No application changes or fresh runtime tests are claimed.

</div>

# 01 | Mandate, evidence and baseline

## Release charter

HOUZEY is the operating system for a family-owned Kenyan rental portfolio. The next proposed release, v0.9.5, is an experience, intelligence and communication update to the working Owner-Operator application. Its three workstreams are Experience (navigation, interaction and usability), Insights (visual analytics and due dates), and Connect (multi-tenant communication). Finance and Operations remain the underlying authoritative capabilities. These names organise work, not new products, separate installations or separate databases.

**Decision status:** the user approved the application-wide UX refactor and requested charts, due-date heat bars and messaging to multiple tenants. The user explicitly confirmed that the repeated inspection notices and rent reminders in the screenshots were deliberate push and alert tests. They are not a confirmed duplicate-delivery defect. Other detailed UI and engineering decisions in this specification are proposed implementation contracts, subject to repository validation. Nothing here represents newly shipped functionality.

### Product outcomes

A tenant should find what is owed, when it is due, how to pay, a receipt or support without learning ERP terminology. A caretaker should identify a unit, complete work, record evidence and know whether it has synchronised. An operator should see a property problem, drill into the affected records, select eligible recipients and act with traceability. Finance should retain full evidence, ledger accuracy, reconciliation and approvals. An owner should distinguish actual rental income, outstanding charges, protected money and provisional or approved reporting positions.

### Baseline and authority

| Item | Inspected state |
|---|---|
| Repository | https://github.com/davemusau00/HOUZEY_SINGLE_OWNER |
| Branch | main |
| Commit | 87b56877c04c655aa9e0ea1cc0a77b2289148fb4 |
| Commit message | Ship HOUZEY owner workflows and message push v0.9.4 |
| Commit time | 3 December 2026, 22:33:50 EAT |
| Package | 0.9.4; React 19.2.4, Vite 7.3.8, Node >=22.13.0, lucide-react, web-push |
| Persistence | Existing SQLite server runtime and forward SQL migrations in drizzle/; do not replace for this release |
| Existing verification | npm test; npm run build; npm run verify; npm run rehearse; npm run rehearse:login |
| Evidence level | Static source inspection in preceding turns; user screenshots and clarification; not a runtime or production audit |

The canonical repo instructions are AGENTS.md, docs/PRODUCT_AND_ENGINEERING_SPEC.md and docs/ACCEPTANCE_TESTS.md. Recheck HEAD, inspect any intervening changes and run baseline commands before implementation. Existing tests and historic release records are not evidence of a fresh successful run. Source links below are pinned to the inspected revision.

## Findings register

| ID / priority | Verified observation | Effect / disposition |
|---|---|---|
| F01 / P0 | App.jsx 198–199 has separate profileOpen and dialog state. Lines 488–490 render AccountPanel in the main flow. | Profile moves page content down instead of behaving as an overlay. Replace. |
| F02 / P0 | App.jsx 263–274 popstate and 306–315 go() clear dialog, not profileOpen; navigateWorkspace at 324 separately closes profile. | Tenant tabs and other routes can retain unwanted profile state. Consolidate transitions. |
| F03 / P1 | App.jsx 82–123 includes account ID copy, push settings, password and session disclosures, logout and install guidance in one inline card. | Preserve real actions but reorganise into account menu and settings screens. Clipboard fallback currently tells phone users to select an ID that is not displayed. Provide a usable safe fallback. |
| F04 / P1 | OperationsPage.jsx 100–111 renders PropertyPicker for all nonfinancial views, including one-property portals. | Unnecessary input and header duplication. Hide single authorised choice; compact switcher for many. |
| F05 / P1 | portal.jsx 199–226 reads per-subject/per-property local language, renders dropdown every page. | Move preference to account; migrate old values, retain fallback and distinguish communication locale. |
| F06 / P1 | forms.jsx 9–16 uses native Select; 71–73 uses Reveal based on details/summary; 105–108 uses native PropertyPicker. | Repeated form-like UI. Use context-appropriate selectors and explicit workflow launches; retain suitable native controls. |
| F07 / P1 | maintenance.jsx 16–22 has title, normal/urgent priority and description; 54–65 uses status dropdown and Reveal. | Guided form with radio cards, segmented filter, optional supported evidence. No invented backend priorities. |
| F08 / P1 | portal.jsx 117–120 stacks Repairs, Enquiries, ArrearsDesk; 137–146 combines receipts and delivered notices. | Help becomes action centre; History focuses on receipts; notices move to inbox/detail. |
| F09 / P1 | communications.jsx 234–242 uses Modal drawer with simple list of alerts. | Add filters, read state, direct target navigation and bulk read with server support. |
| F10 / P1 | OperationsPage.jsx 41–47 focusOperationTarget opens nearest details and focuses summary. Portal target resolution sends notices to History (209). | Migrate navigation targets alongside UI; retain contextual help and old links. |
| F11 / P1 | portal.jsx 102 reads model.tenancies[0]; 209–212 prefers explicit selected tab over inferred target tab. | Audit multi-tenancy assumption and precedence of explicit deep links. Do not expose another tenancy. |
| F12 / P1 | portfolio.jsx 46–53 local CSS bars; Reports 85–98 computes cumulative receipt pace. | Good baseline, expand charts and definitions. |
| F13 / P1 | communications.jsx 49–78 selects one tenancy per notice; actions.mjs 394–410 creates one record and protects delivered notice from same-record resend. | Extend to private multi-recipient broadcasts. Reuse existing delivery semantics. |
| F14 / P1 | server/operations/arrears.mjs 60–77 requires overdue undisputed balance, matching amount, active recipient and no same-bill/day reminder; checks book version. | Preserve and extend eligibility, not bypass for bulk. |
| F15 / P1 | package.json has Node tests and Vite build but no dedicated browser-test dependency/script. | Add reproducible browser tests, preferably Playwright, after baseline. |
| F16 / closed | Screenshots contain repeated inspection and rent notices. User confirms intentional testing. | No defect investigation required on that evidence. Test accidental duplicates independently; keep legitimate repeated notices. |

### Existing strengths to preserve

The shared Modal in components.jsx 60–89 already uses native dialog.showModal(), Escape/cancel, backdrop click, body scroll lock and focus restoration. Workspace navigation has desktop sections and mobile shortcuts; workspace-navigation.css already accounts for device safe areas and bottom-nav spacing. CommandForm serialises FormData, validates numeric minor units, resets after success and supports local field drafts. useResource aborts obsolete requests and retains data only for the same path. MessagePushSettings has real device capability, permission, browser subscription and server subscription states; no need to replace it. The workspace refreshes on focus and at a 20-second interval when visible and online. Existing tests cover auth, finance, operations, workspace, backup, push and PWA. These are foundations, not claims of production readiness.

### Evidence index (relative to pinned commit)

- [App shell, profile and routing](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/App.jsx)
- [Primitives and Modal](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/components.jsx)
- [Operations routing](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/features/operations/OperationsPage.jsx)
- [Portal](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/features/operations/portal.jsx)
- [Forms](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/features/operations/forms.jsx)
- [Communications](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/features/operations/communications.jsx)
- [Report UI](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/features/operations/portfolio.jsx)
- [Report source](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/server/operations/portfolio.mjs)
- [Notice commands](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/server/operations/actions.mjs)
- [Arrears safeguards](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/server/operations/arrears.mjs)
- [Push link resolver](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/lib/message-notifications.mjs)
- [Device push settings](https://github.com/davemusau00/HOUZEY_SINGLE_OWNER/blob/87b56877c04c655aa9e0ea1cc0a77b2289148fb4/src/features/auth/MessagePushSettings.jsx)

### Non-goals and controls

No new SaaS signup, subscription billing, marketplace, agency fee redesign, database replacement or invented bank integration. No changes to payment allocation, verified balances, financial approvals, existing accounting semantics, receipt identity, both KCB collection channels or access-control boundaries. Do not reset data or overwrite financial histories. Existing production deployment, credentials and actual data are not inspected. Live KCB/SMS/provider availability and real-device push reliability require separate evidence. Any necessary schema migration is additive and tested; any changed financial behaviour requires explicit product-owner review.


# 02 | Experience: application shell and interaction contract

## Design principles and visual grammar

Preserve HOUZEY's forest green, warm cream, white cards, DM Sans body and Instrument Serif editorial headings. Use the serif for a useful page title rather than repeatedly printing the property name. Fewer borders and less nested card chrome; clear hierarchy, whitespace, consistent iconography and plain-language task labels. One primary action per form. Do not use colour alone, tiny chevrons, or invisible gestures to communicate an action. The following palette is a proposed extension; reconcile with existing CSS tokens before adoption.

| Token | Example | Use |
|---|---|---|
| brand/deep | #193F32 | Main balance card, selected context |
| brand/primary | #214B3C | Primary actions and navigation |
| surface/base | #F4F5EF | Warm page background |
| surface/card | #FFFFFF | Cards and overlays |
| surface/selected | #E3EBDD | Selected rows or tabs |
| ink | #17382B | Primary text |
| muted | #536C5E | Secondary text, test contrast |
| line | #D7DFD5 | Subtle dividers |
| semantic/success | #39765A | Settled, completed |
| semantic/warning | #D4A548 | Deadline urgency, not penalty |
| semantic/overdue | #B84F43 | Late balance; use dark readable label |
| semantic/review | #6D90A9 | Under review; never imply verified |

Use 4/8/12/16/24/32px spacing tokens; preferred touch targets 44–48 CSS px; no tiny icon-only trigger without accessible name. Text should remain readable at 200% zoom, including Kiswahili. Design for 320, 360, 390, 412, 768, 1024 and 1440 CSS px. Use responsive content breakpoints, not device-brand detection. Contrast target WCAG 2.2 AA (4.5:1 ordinary text, 3:1 large text and meaningful component boundaries); verify combinations rather than assuming every semantic hue is safe. Visible focus, screen reader labels, keyboard traversal, reduced motion, no hover-only information, adequate live status announcements. Keep charts and tables navigable and offer text equivalents. Provide sticky actions only if they do not cover the focused field, keyboard or bottom navigation.

## Shell and navigation

The shell owns identity, authorised property/tenancy scope, route, locale, resource refresh, connectivity, notification count, help and overlay lifecycle. Tenant bottom navigation retains Rent, History, Statements and Help; bell leads to notices and account avatar to settings. Desktop may display tabs/sidebar. Avoid simultaneous active desktop/mobile navigation in accessibility tree. Caretaker gets task-oriented navigation for Today, units, repairs, expenses, messages, checklists and readings as permitted. Management retains Today, queue, properties, tenants, books, billing, payments, reporting, operations and settings. Owner portal retains Overview, Statements and Activity. Mixed-role accounts require explicit context, never just a tenant-only assumption.

### Unified overlay controller

Replace independent profileOpen with a single active overlay model, e.g. `{kind, payload, origin, dirtyPolicy}`. Kinds include account, account-settings, alerts, help, search, quick, navigation, selector, filter, confirmation, form and orientation. One primary surface at a time; a confirmation is a controlled child state, not arbitrary nested dialogs. Desktop account is anchored popover; mobile account is a bottom sheet; complex forms are dedicated routes or full-screen mobile dialogs. Extend existing Modal native dialog and add a nonmodal popover where appropriate. Do not use a focus trap for a nonmodal popover; modal surfaces trap focus and make background inert. Use a stable trigger ref, meaningful initial focus and safe fallback if trigger unmounts. Do not restore focus to a stale trigger after deliberate navigation. Handle body scroll lock ownership and cleanup across replacement/unmount; backdrop pointer sequence should not dismiss when drag starts inside.

| Event | Required transition |
|---|---|
| Tap same trigger | Close clean account/popover; no page shift |
| Outside click / backdrop | Dismiss non-dirty dismissible surface |
| Escape / explicit X | Close top surface; restore sensible focus |
| Android or browser Back | Close current overlay first when history entry exists; next Back navigates |
| Another header tool | Replace clean surface; never leave profile under new modal |
| Tenant tab, workspace route, property change | Close overlay, preserve correct selected route and focus |
| Notification or search result | Resolve target with permission, close then open correct detail |
| Unsaved changes | Save permitted scoped draft or ask discard; cancel returns to form |
| Submit pending | Avoid accidental duplicate submit; safe close policy, preserve result or pending status |
| Session expiry/logout/revocation | Close, clear private view state/drafts per policy, return to auth |

Browser history design: record overlay history only when necessary for Back; opening/replacing/closing must not create back-button traps or extra phantom entries. Test direct URL loads, repeated trigger taps, popstate, history replacement, refresh, deep links and OS Back. Do not change document scroll position when opening account; restore on dismissal. When route changes, focus destination heading and scroll to target. Existing routeURL/locationRoute and go() are migration points; integrate navigation without adding a competing router unless necessary.

## Account menu and settings

Menu header shows avatar, display name, masked phone where appropriate, role and current property or workspace. Rows: Personal information (read-only verified phone, account ID copy and safe fallback; phone changes remain authorised workflow), Language (English/Kiswahili), Notifications (device state, existing MessagePushSettings), Security (change password, active sessions, revoke other sessions if supported), Install HOUZEY (only when available/relevant), Help & support, Sign out. Show release metadata unobtrusively. Move install instructions to contextual help when not installed or unsupported. Use existing authentication endpoint and password policy; changing password revokes sessions and requires sign-in again. Preserve actual session revocation and shared-device policy. Never persist raw passwords in drafts or browser storage. On copy failure show selectable authorised identifier, not misleading success. Do not confuse account ID with tenancy reference.

### Notification centre

Use list or drawer/full-screen inbox, newest-first, All/Unread with category filtering (payments, property notices, support, operations, access). Show title, safe excerpt where authorised, property, timestamp and explicit read state. Mark one or all scoped records read with server-backed endpoint or validated command; announce failure, reconcile unread badge. Separate notice delivery, device push and read states. No raw financial content in push previews. Selecting notification resolves authorised bill, receipt, repair, notice or team thread; route handling should work from cold PWA start and signed-out redirect. If unavailable show safe explanation and return to inbox, not a blank page. Group related notifications visually only, without deleting records or hiding legitimate repeated messages. Migrate old notices routed into History to dedicated detail destinations; preserve old links.

## Selector rules and form lifecycle

| Choice type | Default pattern | Interaction notes |
|---|---|---|
| Single authorised context | Read-only context label | No redundant picker; do not guess among multiple tenancies |
| 2–4 short states | Segmented buttons | Filter without scrolling; aria-pressed or appropriate tab pattern |
| Mutually exclusive explained choices | Native radio/radio cards | Entire card clickable; selected icon + text |
| Long record list | Searchable list/sheet | Search name/reference/unit, selected row, empty and retry; server search for large datasets |
| Multi-record audience | Multi-select sheet/list | Selected count, select visible vs all matching, clear, confirm |
| Date or month | Month picker/native date | Previous/next, exact period label, date validation |
| Advanced filters | Filter sheet | Apply, clear, active count, removable filter chips |
| Small conventional forms | Native select may remain | Accessibility, familiar keyboard and native mobile support |

Operational actions (request repair, record payment, dispute bill, submit readings, create tenant, approve expense) must use visible action buttons, dedicated screens or form dialogs; details/summary remains for optional read-only explanation, not primary workflow discovery. Avoid a stack of several empty sections before actions. Form state: idle -> editing/dirty -> validating -> submitting -> confirmed or recoverable error; discard explicitly, offline save only permitted data. Input labels and helper text persistent; use appropriate inputMode/autocomplete. Show field-specific errors and top summary, focus first invalid field; retain values and selected record on failures. Disable duplicate submission with synchronous guard; server idempotency still required. Reset controlled and uncontrolled fields only after authoritative success. Respect FormData names, required, defaultValue/value, onChange event contracts, submitter and repeated fields via getAll; no Object.fromEntries loss of multi-select values. Maintain minor-unit conversion and validation. Attachment picker uses existing scoped evidence APIs, limits and accepted formats; no fake upload success. Provide draft last-saved time, queue/sync/failure distinction; never store sensitive finance or auth forms offline by default.

### Shared state and locale

Create account-level interface locale, migrated from existing per-subject/property local preferences with deterministic precedence (explicit new account setting > existing stored preference for current context > tenancy default > English). Handle blocked storage; prefer authenticated preference persistence if supported, otherwise transparently device-local setting until a backend change is approved. Communication language remains per recipient/tenancy, not operator UI. Update account shell, forms, status labels, chart legends, date/number formatting, errors and help. Keep source keys stable; add translation tests. Do not translate identifiers or financial references. Handle mixed/long text without clipping.

Property scope: resolve authorised records first; display one as text, many as compact switcher with search. Never infer another tenancy based on name or first item. Verify whether current API exposes multiple tenancies for one subject; introduce explicit scoped tenancy choice if needed. On switch, cancel obsolete requests, clear selected targets/form state safely, and do not display old property data while loading. Preserve permission restrictions at every backend call. Read-only historical access follows actual grants, not new UI filters.


# 03 | Screen inventory, workflows and shared components

## Role-specific product experiences

HOUZEY Home (tenant), HOUZEY Care (caretaker) and HOUZEY Manage (owner/operator/staff) are experience labels only. They use the existing authenticated application, shared database, APIs and access rules. Do not create separate app shells with competing navigation or mock business data. Owner/delegate portal is a restricted view, not full finance authority. Technical admins retain account administration without automatic financial access.

| Screen or route group | Existing source / migration focus | Target experience |
|---|---|---|
| Sign in, activation, recovery | auth/SignIn.jsx; server/auth/ | Phone-friendly form, password reveal, validation, recovery status, no credential persistence |
| Account/profile | App.jsx; auth/Accounts.jsx; MessagePushSettings.jsx | Responsive menu, separate personal info, language, notification, security and sign-out screens |
| Today / work queue | portfolio.jsx; work-queue.jsx | Prioritised next actions, overdue/urgent indicators, direct target routes |
| Properties / setup | properties.jsx; OperationsPage.jsx | Property cards, accessible scope switcher, guided setup and readiness states |
| Units / tenancies | register.jsx | Search by unit, tenant and reference; status filters, detail and guided tenancy form |
| Census | census.jsx; drafts.jsx | Quick field capture, existing draft and sync feedback, unit navigation |
| Checklists | checklists.jsx | Assigned recurring tasks, progress ring, completion evidence, approval state |
| Meter readings | readings.jsx | Sequential units, numeric keyboard, previous reading, validation, draft and sync |
| Billing and books | billing.jsx; BookView.jsx; BookForms.jsx | Issue preview, eligibility and confirmation; month context, preserve controls and ledger |
| Payments / reconciliation | DailyFinance.jsx; Transactions.jsx; collections.jsx | Filtered review queue, record and evidence details, verified vs reported status |
| Deposits / owner finance | portfolio.jsx; BookView.jsx | Separate protected funds, approval controls, accurate totals |
| Expenses | expenses.jsx | Request, approve, record actual expense, evidence and status timeline |
| Repairs | maintenance.jsx | Action entry, priority choice, assignment, record timeline, close/reopen as authorised |
| Reports | portfolio.jsx | Scoped chart dashboards, chart-to-list drilldown, exports and as-of dates |
| Documents | documents.jsx | Preview, download, accessible receipt actions, A4 and 80mm parity |
| Messages | communications.jsx | Team inbox, notices, broadcasts, recipient filters, campaign details |
| Settings | OperationsPage.jsx; integrations.jsx; collections.jsx | Grouped settings, route-aware sections, protected integration credentials |
| Accounts and access | Accounts.jsx; communications.jsx | Searchable account/role lists, recovery approvals, verified phone change, invitation workflow |
| Help and learning | HelpCenter.jsx; ProcedurePanel.jsx; SearchDialog.jsx | Contextual help, guides, global search, tours; retain progress and all targets |
| Tenant Rent | portal.jsx | Actual verified balance, upcoming due, payment progress, instructions, bills and quick actions |
| Tenant History | portal.jsx | Verified receipt list, reversal states, dates and document actions |
| Tenant Statements | portal.jsx | Mobile ledger, period and download/print, clear unavailable state |
| Tenant Help | portal.jsx; maintenance.jsx; communications.jsx; arrears.jsx | Support action cards, repair, missing payment and eligible dispute forms, consolidated request status |
| Tenant notices | portal.jsx; communications.jsx; message-notifications.mjs | Separate inbox/detail, push deep links and server read state |
| Owner portal | portal.jsx | Scoped approved position, activity, statements and relevant charts |
| Caretaker portal | portal.jsx; field-drafts.js | Assigned work, readings, repair/expense updates, internal messages, offline drafts |

## Tenant workflows and examples

### Rent and payment

On sign-in resolve authorised context. Show property/unit once, then current outstanding amount with currency and as-of. If an issued bill exists, show exact due date, countdown, payment progress, deposit and credit separately. For no bill show “No bills have been issued yet”; never claim paid when data is absent. Payment instructions display verified configured receiving account details and collection reference only as allowed. Copy actions confirm actual clipboard success or expose selectable text. Link to bill detail, receipt and missing-payment report. Pay Now only if actual supported integration exists; do not add a decorative button that cannot collect. Preserve two KCB channels and external/unknown payment destination reporting.

Example: December rent KSh 15,000, KSh 10,000 net verified, KSh 5,000 outstanding, due 8 Dec, as of 3 Dec: “5 days until due”, 66.7% paid. A report of another KSh 5,000 is acknowledged as under review, not added to verified progress. When verified balance becomes zero, show settled; if reversed, show adjusted balance and actual due date. For several bills, display oldest overdue and next upcoming separately with bill-specific detail.

### Repair and support

Help landing: Request a repair, Report a missing payment, Dispute a bill, Contact management (only if real supported channel), and request list. Repair: prefill scope, retain required title and description, normal/urgent radio cards with explanations. Category suggestions may populate title without new backend enum; optional photo only via supported evidence API. Show submit pending, error retaining input, then real ID and status. Emergency guidance should direct to caretaker/emergency services without promising dispatch; formal emergency priority is not supported in baseline. Open/Closed/All segmented filters map to existing states; keep new, assigned, in_progress, done, closed timeline and tenant-visible updates only. Payment enquiry: enter amount, reference, date, reported destination, evidence if allowed; clarify awaiting verification; show verified link only after finance review. Dispute: choose authorised eligible outstanding bill, amount within remaining undisputed balance, reason/evidence; if no eligible bills explain why; track awaiting review/resolved/rejected. Do not mark dispute resolved client-side.

### Account, notice and document navigation

From History open account; underlying scroll remains. Tap language then select Kiswahili; menu closes or returns to settings with saved preference. Open Security, change password using existing endpoint, then reauthenticate. Back/cancel never submits. Open a notice from bell or PWA push; resolve opaque ID through signed-in workspace, show notice detail, acknowledge server read. Old History notice link redirects to same permitted detail. Receipt history uses cards on phone and table on desktop; distinguish reversed and partially reversed; print and download from real receipt record. Statements show data period, as-of, verified vs approved and export from same data.

## Staff, owner and caretaker workflows

Operator: choose property, open chart for due soon, view matching records, choose recipients, preview financial reminder, verify permissions and dispatch, inspect delivery outcomes. Finance: open unmatched payment, confirm source and amount, preserve claim/verification/allocation distinction, approve or return with audit. Owner: filter report by property and period, compare billed and verified figures, open approved statement, verify protected money remains distinct. Caretaker: open assignment, select authorised unit, capture reading or repair/expense evidence, save offline draft where permitted, sync on reconnection, show conflicts and explicit submission result. Account admin: review reset request, verify holder, approve through existing controls, preserve session invalidation. No new permissions implied by redesigned screens.

## Component catalogue and contracts

Names below are proposed API boundaries, not shipped modules. Use React props/JS in the existing codebase, add types or JSDoc as appropriate. Component state should have one owner; maintain compatibility exports from components.jsx and operations/forms.jsx until all callers migrate.

| Component | Core contract | Invariants |
|---|---|---|
| AppShell, ContextHeader | identity, role, scope, title, actions | Responsive, no repeated controls, no private stale context |
| OverlayProvider | active kind/payload/origin; open, replace, close, back | Single primary surface; dirty guards, safe focus/history |
| ResponsiveDialog, BottomSheet, Popover | open, title, onClose, variant, footer | Modal inert/focus, nonmodal popover focus; Escape/backdrop/safe areas |
| AccountMenu, AccountSettings | account, routes, permissions, install capability | Existing sign-out/security APIs; no inline expansion |
| NotificationCenter, NoticeCard | scoped alerts, filter, read, open | Server read status, stable target IDs, no sensitive push content |
| PropertySwitcher, PropertyContext | options, value, onChange | One option read-only, invalid scope rejected |
| LocaleProvider | locale, setLocale, fallback | Preserve migration and account scope; translation coverage |
| SelectionSheet, SearchableSelect | items[id,label,meta], value, onChange, search | Keyboard support, loading/error/no results, authorised IDs |
| MultiSelect, TenantMultiSelect | values[], onChange, search, selection scope | Distinguish visible/all matching; preserve stable IDs, getAll |
| SegmentedTabs, ChoiceCard | options, active, onChange, label | Correct semantics, full hit area, not colour-only |
| ActionCard | label, detail, icon, action, disabled reason | Explicit launch; no hidden disclosure for main task |
| FormScreen, CommandForm | form id, fields, run, busy, reset, dirty, draft | Validate, retain values, server-confirmed success, no duplicate requests |
| Field, Note, Select | name, label, required, value/default, events | Native-compatible FormData, input modes and errors |
| MonthPicker, FilterSheet | range, period, constraints, apply/clear | Stable reporting scope, date/calendar correctness |
| Panel, EmptyState, Skeleton | title, variant, state, action | Missing vs zero data, contextual next action |
| ResponsiveRecordList, Table | rows, keys, headings, action, empty | Accessible table/card parity, keyboard and mobile detail |
| Timeline, StatusTimeline | events, publicOnly, labels | Actual timestamps, permission-filtered history |
| StickyActionBar | primary, secondary, pending, inset | Keyboard/safe-area aware, no obscured content |
| AttachmentPicker | evidence scope, files, validation, upload state | Existing file APIs, limits, scoped access, actual upload state |
| Toast, InlineFeedback | state, message, retry, severity | Accessible live announcement, no fake success |
| Chart components | see Chapter 04 | Same definitions as authoritative scoped data |
| Communication components | see Chapter 05 | Private per-recipient records and checked dispatch |

### Migration architecture

Proposed layout: `src/ui/{overlays,selectors,forms,navigation,feedback,records,charts,communications}` and `src/shell/{AppShell,OverlayProvider,AccountMenu,NotificationCenter,PropertyContext,LocaleProvider}.jsx`. Keep `src/features/{auth,books,operations}` for business features, `src/lib` for API, format, draft and resource hooks. Extend existing shared styles and use compatibility exports. Do not move every file at once. Start with overlay state and account vertical slice, then adopt primitives within tenant support and finance-safe workflows. Update `focusOperationTarget`, help `showSection`, search results, `routeURL`, `locationRoute`, `openAlert`, `messageNotificationRoute`, and target resolution together. Do not remove legacy links until tested migration.

## Common states and resilience

For each resource: loading skeleton, empty with reason/action, loaded, stale retained data marked as-of, error with retry, no access with contact guidance, offline, submitting, confirmed and conflict. Preserve last-known data only within identical authorised scope; no cached previous tenant/property display. On session revocation or logout, clear private UI and sensitive draft/cache state. On polling failure show stale status; retain last correct data when safe. Refresh only while visible/online, avoid overlapping requests, handle stale book revisions and show safe review rather than silently overwrite. Use existing safe offline field draft infrastructure; financial actions and official receipts require connectivity. Test refresh, low bandwidth, slow request, network loss mid-submit and retry.


# 04 | Insights: chart system, data semantics and due-date intelligence

## Purpose and existing sources

The present portfolio UI has a local CSS horizontal Chart, reporting tabs Collections, Arrears, Accounts, Occupancy and Owner position, and cumulative pace calculated from receipts/corrections. The server portfolio function filters by authorised property, owner, period; `asOf` is the earlier of period cutoff and Kenya today. It exposes trend, channels, receipts, corrections, outstanding, arrears and disputed amounts; signed `days` is positive overdue. Tenant portal shows issued bill due dates and balances. Extend this source; do not create a separate client financial model. Historical reports must never drive live collection campaigns without server revalidation.

## Metric dictionary

Use authoritative definitions from current finance proof and API. Names and exact denominator must appear in chart details. Where the existing API cannot provide a trustworthy numerator/denominator, label unavailable or add a scoped server read model with tests. Amounts are integer minor units; display in KSh using locale-aware formatting; compact values always have exact-value equivalents.

| Metric | Definition / caveat |
|---|---|
| Issued charges | Issued bill amounts for scoped period; rent and utilities may need separate totals |
| Verified rent applied | Authoritative net allocations to rent, not total incoming cash or payment claims |
| Verified collections | Clearly label scope (rent only vs rent/utilities vs incoming receipts); subtract applicable reversals |
| Outstanding | Remaining authorised bill balance per proof; disputed portion separately identified |
| Overdue | Outstanding bills whose original due date is earlier than as-of; not the same as eligible reminder amount |
| Not overdue | Outstanding due today or later; use date bands below |
| Collection rate | Net rent applied / comparable issued rent, not mixed numerator and denominator; zero denominator = N/A |
| Payment progress | Net amount applied to particular issued bill / comparable issued amount, capped visually; credits separate |
| Eligible reminder balance | Server-validated overdue/upcoming amount after policy, open disputes and pending-claim holds; no client inference |
| Occupancy | Occupied confirmed units / valid unit inventory at defined period/date; unconfirmed separate |
| Deposit and protected funds | Held separately from earned rent and available operating funds |
| Net operating position | Existing authoritative income and approved actual expenses under defined report basis; do not invent profit from cash alone |
| Cash bridge | Opening/receipts/transfers/approved payments/closing consistent with existing ledger; protected funds distinct |
| Maintenance turnaround | Actual timestamps by status; open cases show elapsed age, not completed duration |
| Reminder delivery rate | Delivered portal recipients / intended eligible recipients; report failures/exclusions separately |

### Due-date engine

Use date-only comparison in Africa/Nairobi, not elapsed clock hours or browser timezone. `daysUntilDue = calendarDay(due) - calendarDay(asOf)`. Current server uses inverse `days`, so centralise adapter. Tenant live view uses Kenya today from authoritative source; report uses its `asOf`. Preserve original issued due date. Grace period only influences permitted escalation. Do not calculate due date by assuming every tenant pays on the first. Issuance date and due date may differ by lease and bill. If no issued bill, no due date, unknown balance or stale data, display state explicitly. Never show late status for verified settled bill. Partially paid, dispute, pending claim, credit and reversed are independent flags rather than conflicting statuses.

| State | Suggested colour | Label and behaviour |
|---|---|---|
| Settled | #39765A | Fully paid; suppress deadline warning |
| >7 days left | #8BAA83 | Exact days and due date |
| 4–7 days | #A8AE68 | Approaching due date |
| 1–3 days | #D4A548 | Due soon |
| 0 | #D18B35 | Due today |
| 1–7 overdue | #C6754F | Exact days overdue |
| 8–30 overdue | #B84F43 | Exact days overdue |
| 31+ overdue | #853E43 | Long-standing overdue |
| Pending/disputed | #6D90A9 | Under review; no coercive reminders for affected amount |
| No issued bill / unknown | #D4D9D3 | No bill / data unavailable, not settled |

Time bar represents elapsed billing window only when valid issue-to-due interval exists: clamp((asOf - issued)/(due - issued), 0, 1). On due day fill 100%; overdue remains filled with label and severity; invalid or zero-length window use non-percentage urgency indicator. Payment bar is separate: clamp(net verified applied / issued amount, 0, 1). A claim does not change it. For multiple bills choose oldest overdue first and next upcoming separately; aggregate only with explicit scope and denominator. Recompute at Kenya midnight and when data refreshes, not from arbitrary 30-day assumptions. Historical charts freeze at stated as-of date.

### Worked examples (fictional)

| Scenario | Inputs at 3 Dec 2026 | UI output |
|---|---|---|
| Upcoming partial | 15,000 billed; 10,000 verified; due 8 Dec | KSh 5,000 outstanding; 5 days; 66.7% paid |
| Due today | 15,000 billed; 0 verified; due 3 Dec | KSh 15,000; due today |
| Overdue | 15,000 billed; 0 verified; due 29 Nov | 4 days overdue |
| Fully paid late-date bill | 15,000 billed/applied; due 29 Nov | Fully paid; no red overdue bar |
| Claim pending | 5,000 verified outstanding; 5,000 claimed | 5,000 outstanding, claim under review; no invented receipt |
| Open dispute | 15,000 outstanding, 4,000 disputed | Total due and disputed separate; eligible reminder determined server-side |
| Reversal | Previously settled; 3,000 reversal | Recomputed outstanding and original due date; linked correction |
| Not issued | No issued bill | No bill yet, not “fully paid” |
| Historical report | As-of 30 Nov; bill due 3 Dec | 3 days remaining, report date visible, not live audience |

## Visualisations and component contracts

| Component | Inputs / action |
|---|---|
| MetricCard, Sparkline | label, exact amount, period, comparator, trend, stale/source state; open supporting list |
| TrendChart / AreaChart | ordered date/period points, actual vs comparable target, units, gaps, selection |
| GroupedBar / RankingChart | scoped properties or periods; comparable series and zero baseline |
| CollectionProgress | issued denominator, net verified numerator, separate outstanding/disputed labels |
| DueCountdownBar | due, issued, asOf, balance, flags; open bill; text equivalent |
| DueBucketBar | mutually exclusive date buckets, count or KSh toggle; filter supporting records |
| UnitHeatmap | real unit/block/floor IDs, status, authorised scope, unknown/vacant distinction; select unit |
| CalendarHeatmap | date, count/net amount, missing vs true zero; select day |
| DonutBreakdown | non-negative parts with explicit total; occupancy/channel composition; legend and list |
| WaterfallChart | signed components and reconciled endpoints; no invented accounting categories |
| ProgressRing | completed/eligible task count; N/A if none; textual denominator |
| ChartLegend, ChartTooltip | keyboard/touch accessible exact values, text not colour-only |
| ChartEmptyState, ChartDataTable | clear missing/zero distinction; table/export from same dataset |
| ChartActionBar | selected scope, open records, prepare audience (never auto-send) |

### Visual rules

Use brand green as primary series, restrained semantic accents for urgency/review, neutral axes/gridlines, readable ticks, no gratuitous 3D or misleading area. Label chart title, metric, units, property/owner scope, period and as-of. Mobile: simplify ticks, wrap legends, maintain readable tooltips and offer table view; no forced horizontal page overflow. Desktop: align panels, compare same scale/period when meaningful. Keyboard and screen readers can reach equivalent values; colour never sole status. Respect reduced motion, contrast, print backgrounds and data tables. Prefer lightweight SVG/CSS reuse; evaluate a React chart library for accessibility, bundle size and maintenance before adding it. Do not import many overlapping libraries. Test negative corrections, zero values, missing dates, one point, huge values, long property names, and large portfolios.

### Dashboard designs by role

Tenant: bill balance hero, exact date and days left, separate progress, own history and timeline, latest notice. Management Today: issued vs verified, overdue amount/count, collection pace, work queue, occupancy and exceptions. Reports Collections: daily cumulative net versus comparable issued amount, monthly rent trends, payment channel composition, drilldown and CSV. Arrears: age groups 1–30, 31–60, 61–90, 91+ plus due today and upcoming pipeline; amount/count toggle. Accounts: verified financial categories and protected balances, reconciliation and cash bridge. Occupancy: occupied, vacant, unconfirmed and lease expiry. Owner: approved statement vs current provisional figures, operating income/expenses, occupancy, collection comparisons. Caretaker: assigned tasks, inspections, meter readings, open repairs age; no tenant finance data unless explicitly authorised.

### Building heatmap

Render actual properties, blocks, floors and unit identifiers; do not invent spatial coordinates or infer floor from string labels. Use floor/section grouping when real metadata exists; else a labelled unit matrix. Paid, part paid, due soon, overdue, review, vacant and no-data are distinct; status precedence documented per mode (e.g. vacant/no bill, settled, overdue or upcoming plus partial/review flags). Provide mode switch: rent, occupancy, lease expiry, repairs, readings, inspections. Select unit to see authorised detail; selected cells retain outline and label. Filters dim or hide unrelated rows without changing selected recipient scope silently. Counts are distinct units or tenancies as labelled, not number of bills. Keep heatmap private to authorised staff/owner. For phone use fewer columns or responsive grid; accessible list equivalent.

### Actionable data flows

Chart selection -> filtered record list -> inspect actual bills or units -> eligible audience builder -> preview -> confirmation -> server revalidation -> send -> per-recipient outcomes. A chart selection does not send or modify anything. If user changes period/property, reset or revalidate selected records. Live financial reminder audiences must come from current scoped server data, not a historic snapshot. Export and charts share data definitions; ensure totals match reports and ledger. Add tests for cross-property/owner filters, roles, date cutoff, corrections, protected balances and reconciliation.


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


# 06 | Delivery roadmap, acceptance and release gates

## Execution plan

All tasks are planned, not completed. Dependencies are sequencing constraints rather than time estimates. Recheck HEAD before work; proposed branch `feat/experience-insights-connect` and release v0.9.5 may be adjusted. Prefer small reviewable vertical slices and keep production rollback possible. Do not make unreviewed changes to financial semantics.

| Epic | Priority / dependencies | Deliverable / gate |
|---|---|---|
| E00 baseline | P0 / none | HEAD, source inventory, baseline npm verify, fixtures and browser screenshots; record failures before changes |
| E01 shell and profile | P0 / E00 | One overlay lifecycle, popover/sheet, account settings, safe Back/focus/scroll and auth regression |
| E02 shared controls | P1 / E01 | Context/locale, choice/select/multiselect, forms, feedback, responsive records; compatibility and accessibility tests |
| E03 tenant portal | P1 / E02 | Rent/history/statements/help, notice details, actual support and receipts; no lost functionality |
| E04 due-date engine | P1 / E00,E02 | Shared calendar semantics and countdown/payment bars, exact-date unit tests, live vs historical distinction |
| E05 charts and heatmaps | P1 / E04 | Scoped reports, metric definitions, unit matrix and drilldowns; reconcile totals, chart accessibility |
| E06 broadcast workflow | P1 / E02,E03 | Authorised audience preview, templates, private deliveries, idempotent dispatch, migration tests |
| E07 delivery/read centre | P1 / E06,E03 | Filters, bulk read, status and retry, push deep links, real-device checks |
| E08 reminder policies | P1 / E04,E06,E07 | Upcoming/overdue guard extension, scheduler only if durable, policy/restart/hold tests |
| E09 owner/management | P2 / E02,E05 | Richer charts and responsive review workflows, reports/prints preserved |
| E10 caretaker | P2 / E02,E05 | Assigned work, field charts, offline capture, checklists/readings and evidence |
| E11 release gate | P0 / all in-scope epics | Regression, migration, backup/restore, actual Android/PWA, documentation and operator sign-off |

Do not block the urgent profile patch on advanced analytics. Ship independently reviewed fixes if appropriate. If E08 scheduling or SMS dependencies are not ready, keep controls unavailable and explicitly record deferral. Existing portal push and manual communication should continue operating. Separate feature flags or capability checks where needed; do not create deceptive UI.

## Acceptance matrix

Use IDs below in test names, implementation inventory and release notes. A result must contain commit, environment, command, outcome, evidence path and date. No result here is marked passed because implementation has not been run.

| ID | Scenario / expected result |
|---|---|
| UX-001 | Profile opens without shifting underlying content or losing scroll. |
| UX-002 | Outside pointer/backdrop closes clean overlay; drag from inside does not accidentally close. |
| UX-003 | Tenant tab, property switch and staff route close account/clean overlays. |
| UX-004 | Opening Help, alert, search or quick action replaces previous primary overlay. |
| UX-005 | Escape, close button, Android/browser Back dismiss correctly; no phantom history entries. |
| UX-006 | One authorised property shows read-only context; multiple show scoped selector. |
| UX-007 | Invalid/revoked property or tenancy cannot be shown or used; no stale data on switch. |
| UX-008 | English/Kiswahili preference migrates, persists and remains separate from communication locale. |
| UX-009 | Field values survive validation error, network failure and safe navigation; discard confirmation works. |
| UX-010 | Double tap and concurrent submit do not create duplicate records. |
| UX-011 | In-app and push link open exact authorised record, including migrated old History links. |
| UX-012 | Unread counts match server; mark individual/all scoped read, failures reconcile. |
| UX-013 | Keyboard and bottom navigation never obscure focused input or submit action. |
| UX-014 | No unintended horizontal page scroll at 320px; meaningful table scroll permitted. |
| UX-015 | Repair, payment enquiry, eligible dispute create and persist with actual IDs/status. |
| UX-016 | UI-only changes preserve financial balances, receipts and audit trail. |
| UX-017 | Logout, password change and session expiry clear private UI and preserve proper revocation. |
| UX-018 | Caretaker offline drafts are scoped and survive allowed navigation; conflict/retry works. |
| UX-019 | Both languages, 200% zoom, keyboard, focus, screen-reader labels and reduced motion usable. |
| UX-020 | Receipt print (A4/80mm), CSV, search, contextual Help, tour and work-queue links remain functional. |
| UX-021 | Account copy fallback, device push permission states and PWA install capability correct. |
| UX-022 | Controlled/uncontrolled, required and multi-select FormData semantics preserved. |
| UX-023 | Long lists search, no-results and selected count work with large record sets. |
| UX-024 | Multiple tenancy/mixed role context resolved without first-item inference or escalation. |
| IN-001 | 3 Dec to 8 Dec = five days; due today = zero; 29 Nov = four overdue. |
| IN-002 | Kenya midnight, leap day, month/year boundaries and browser timezone do not alter calendar math. |
| IN-003 | Fully settled bill never shows overdue; no bill and unknown date are not paid. |
| IN-004 | 10,000/15,000 = 66.7% paid; claim does not increase progress; reversal recomputes. |
| IN-005 | Time-bar denominator derives actual valid issue/due window; zero/invalid window no false percentage. |
| IN-006 | Historical as-of remains frozen; live countdown updates; historical chart never directly dispatches. |
| IN-007 | Open disputes and claims have separate flags; grace affects escalation, not due date. |
| IN-008 | Chart/CSV/ledger totals match for scope, corrections and comparable metric basis. |
| IN-009 | Missing periods distinguished from zero; zero denominators show N/A; large/negative values render. |
| IN-010 | Unit heatmap uses real IDs/floor metadata; vacant, unknown, paid and review distinct. |
| IN-011 | Chart selection opens scoped supporting rows; chart never sends or posts automatically. |
| IN-012 | Charts accessible via keyboard/table, readable on phone and printable. |
| IN-013 | Owner vs staff vs caretaker vs tenant financial data permissions upheld. |
| CO-001 | Select individuals, all matching, visible and clear; selected counts accurate across filters. |
| CO-002 | Cross-property unauthorised recipient IDs rejected even when API called directly. |
| CO-003 | Broadcast creates private notice per intended tenancy, correct alerts per authorised account. |
| CO-004 | No tenant sees others' recipient names, numbers, balances or campaign list. |
| CO-005 | Preview exact per-recipient language and allowlisted variables; invalid/missing token handled. |
| CO-006 | Paid, disputed/held, no active access and already-reminded cases excluded as policy requires. |
| CO-007 | Payment or access change after preview revalidates and skips/reviews changed recipients. |
| CO-008 | Concurrent duplicate dispatch/retry/restart produces no duplicate successful delivery. |
| CO-009 | Partial failure accurately counted; retry only failed eligible work, no resend of successes. |
| CO-010 | Legitimate intentional identical text sends remain distinct and auditable. |
| CO-011 | Multiple accounts per tenancy, multiple tenancies per account handled without leak. |
| CO-012 | Push provider acceptance distinguished from read/device delivery; generic safe push payload. |
| CO-013 | Existing individual notice and overdue reminder guard/409 behavior preserved. |
| CO-014 | Scheduled jobs survive restart, cancellation stops only unstarted work, Kenya local intent correct. |
| CO-015 | Unconfigured SMS/scheduling never shown as working; cost estimates only if verified. |
| CO-016 | Campaign denominators, excluded/delivered/read/failure counts reconcile. |
| CO-017 | Rate limits, batch caps, invalid inputs, timeouts and stale revision handled safely. |
| CO-018 | Audit identifies actor, scope, decision and outcome; no credentials in logs. |
| CO-019 | Notification read/filter and exact deep links work in installed Android PWA and cold start. |
| CO-020 | General announcements do not incorrectly exclude paid tenants; financial template cannot bypass guards. |
| REL-001 | Existing npm test/build/verify and relevant rehearsals pass or documented blockers resolved. |
| REL-002 | Forward migration from isolated baseline and backup/restore preserves records and permissions. |
| REL-003 | Real-device keyboard, touch, safe areas, notifications and session logout verified. |
| REL-004 | Documentation, migration coverage, operator guide, rollback and release evidence reviewed. |

### Test strategy and commands

Existing scripts: `npm ci`, `npm test`, `npm run build`, `npm run verify`, `npm run rehearse`, `npm run rehearse:login`. Inspect AGENTS.md and scripts before running; use disposable isolated database/fixtures and test credentials. `verify` runs Node test suite, build and smoke script. Add proposed `npm run test:e2e` with Playwright or equivalent browser harness; record dependency/bundle trade-offs and avoid unconfigured CI secrets. Browser tests use fixture roles, test data and real application APIs, no production tenant notifications. Unit test dates, state reducers, selectors, template validation and metric transforms. Integration test scoped server commands, idempotency, migration, financial guards and recipient isolation. Browser test overlay focus/history, keyboard controls, role navigation, chart drilldowns, form submission, sign-out and PWA link. Manual physical Android/iOS if applicable for virtual keyboard and push permission, background/cold launch, installation and print. Check responsive widths 320/360/390/412/768/1024/1440 CSS px; landscape and high zoom. Test slow/offline reconnect, concurrent operator, stale version, session expiry mid-form, long translated labels, blocked clipboard, unavailable push provider and invalid deep links.

### Release and rollout

Start with isolated staging copy and anonymised fixture data. Capture baseline counts, balances, receipt identities, scoped access, notification records, build assets and backup. Review additive migrations and rollback compatibility; if rollback code cannot read migrated DB, document restoration and downtime plan without silently losing writes. Deploy with capability flags as appropriate, update service worker cache/version and test upgrade from installed v0.9.4. No real broadcast until operator has reviewed audience/preview and test channel. Run acceptance suite and operator walkthrough. Record before/after screenshots, test log, actual device/browser, backend and migration evidence; mark each epic done only when tests meet criteria. Track P0/P1 defects, dependencies and deferrals. Preserve protected funds, authorised payments and records. Update README, implementation/backlog, usability review, acceptance tests, workflow coverage, release validation, help and operator guides; add UI_UX_REFACTOR, INTERACTION_SYSTEM, INSIGHTS and CONNECT docs. Keep AGENTS.md existing canonical financial constraints intact; integrate this addendum, do not overwrite root instructions blindly.


# 07 | Visual reference and implementation examples

All values and tenant identities in this chapter are fictional. These are layout and data contracts, not application screenshots, live data or completed features.

## Mobile account and support concepts

![Mobile layout studies: tenant rent, account sheet and support actions](examples/mobile-concepts.svg)

The account overlay is a genuine sheet or popover in implementation, not a card that inserts itself into document flow. The tenant home retains bottom navigation. Support opens dedicated workflow screens. Use the real HOUZEY icon, fonts and existing assets in production.

## Collection and property intelligence

![Dashboard study: monthly collections, due pipeline and unit status heatmap](examples/insights-concept.svg)

In this example, issued rent KSh 480,000 and net verified rent KSh 372,000 give 77.5% collection and KSh 108,000 remaining on the same basis. Due pipeline totals 18,000 + 35,000 + 15,000 + 40,000 = 108,000. For real reports, distinct disputed/held amounts and credits must follow the authoritative definitions. Unit matrix is schematic, not a floor plan. Select a cell to inspect scoped records; selecting a bar filters the record list, never sends a message.

## Messaging design

![Bulk composer and campaign results study](examples/connect-concept.svg)

A campaign with 42 eligible recipients, 38 portal delivered and four failed may have 29 read and nine unread among the delivered. Those categories sum to 42. Push acceptance and portal read are separate. Preview recipients before committing; revalidate eligibility at dispatch.

## Example data contracts (pseudocode, not existing endpoints)

```js
// Shared derived view. Monetary amounts are minor units.
const bill = {
  id: 'fixture-bill-101', issued: '2026-12-01',
  due: '2026-12-08', asOf: '2026-12-03',
  issuedMinor: 1500000, verifiedAppliedMinor: 1000000,
  outstandingMinor: 500000, disputedMinor: 0,
  pendingClaimMinor: 0, source: 'verified',
  stale: false
};
// daysUntilDue = 5, paymentProgress = 2/3
// timeProgress = 2/7, not the payment progress.
```

```js
// Preview contract to be adapted to existing server commands.
const preview = {
  scope: ['fixture-property-a'],
  category: 'financial-reminder',
  selectedTenancyCount: 6,
  eligibleTenancyCount: 3,
  excluded: [
    { tenancyId: '102', reason: 'settled' },
    { tenancyId: '202', reason: 'claim-hold' },
    { tenancyId: '203', reason: 'no-active-portal' }
  ],
  token: 'server-generated-preview-token',
  asOf: '2026-12-03'
};
// Dispatch references the token plus an idempotency key.
// The server recomputes access, amounts and eligibility.
```

Example visual acceptance: at 360px width, open the account menu from a scrolled History page; the content remains fixed beneath backdrop. Tap outside, focus returns to profile. Open repair form, type text, press Back; dirty confirmation appears. Cancel confirmation restores exact draft. Open a due chart, choose “1–3 days”, review real scoped records, select eligible recipients, preview and confirm; if one has paid since preview, no demand goes to that tenant. The actual response explains exclusion and remaining delivery status.


# 08 | Codex developer handoff

Read existing AGENTS.md, canonical product spec, acceptance tests, implementation, usability review, workflow coverage and release validation. Then read all six numbered documents in this pack, previous-approved-direction.md, examples and tracker. Baseline is main 87b56877c04c655aa9e0ea1cc0a77b2289148fb4 (v0.9.4). Recheck actual HEAD and record baseline test outputs before editing. The user approved the UX direction and requested Insights/Connect. Repeated inspection and rent notices were intentional push tests, not a confirmed defect.

Implement in the current application, not a parallel prototype. Start with P0 shell/account vertical slice; reuse existing Modal and auth functions, remove independent profileOpen, centralise overlay dismissal, history and focus, verify mobile and desktop. Then migrate shared form/selector primitives with compatibility exports; preserve FormData, required values, multi-select, controlled/uncontrolled behaviour and minor-unit conversion. Refactor tenant pages, keep Rent/History/Statements/Help, migrate notices to inbox and update deep-link resolvers, focusOperationTarget and help/search targets. Keep actual backend-supported normal/urgent priorities, use scoped evidence workflows, preserve existing financial/security operations.

Implement due-date calendar logic using Kenya date-only semantics, authoritative issued due dates and server scope/as-of. Separate elapsed billing window from verified payment progress; handle no bill, settled, partial, disputed, claim, reversal, stale and historical. Extend existing portfolio data and charts; exact definitions and reconciled totals, accessible drilldowns and data table/print. No chart automatically sends messages. Build private multi-recipient broadcast on existing notice and alert infrastructure, not a group thread. Server-side preview, audience authorisation, current financial eligibility and per-recipient idempotent delivery with durable records and partial outcomes. Preserve same-bill/day overdue guard, book version checks and intentional repeated messages. SMS and scheduling only when actual dependencies verified. No fake push, delivery or read claims. Use forward SQLite migration only if required, no reset or architecture switch.

Work in reviewable commits on dedicated branch, maintaining tracker and acceptance IDs. Run existing npm verify and relevant rehearsals; introduce browser automation, verify roles, responsive widths, Android PWA, accessibility, localisation, data privacy, backup/restore and financial regression. Record actual tests, not guesses. Update docs and operator help. Stop and report material blockers; financial behavior changes require product-owner approval. Scope decisions and unresolved dependencies must be visible in release notes.
