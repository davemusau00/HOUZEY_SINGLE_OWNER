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
