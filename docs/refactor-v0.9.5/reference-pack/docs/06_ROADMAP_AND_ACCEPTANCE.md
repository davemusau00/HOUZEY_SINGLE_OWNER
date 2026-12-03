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
