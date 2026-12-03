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
