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
