# HOUZEY reporting and operational insights

Reporting uses server-derived property books, issued bills, verified allocations and operational records. The implementation detail and proof model are in [Slice 03 insights evidence](refactor-v0.9.5/INSIGHTS.md); this page records the owner/operator contract and links it to the current UI.

## Reading the metrics

- Issued rent, verified allocated rent, cash received, outstanding balance, arrears, deposits, credits and suspense are separate figures. A verified receipt may remain unallocated; a payment claim is not a verified receipt.
- Historical closed-book reports use the approved book snapshot. Open-book reports show their cutoff and current evidence.
- Occupancy uses rentable units with an explicit denominator. Missing data is reported as unavailable rather than silently counted as zero.
- Due-date views use the issued bill's due date and remaining verified balance. A settled bill is not overdue; a claim does not advance payment progress.
- The unit heatmap is a navigation aid for rent, maintenance and lease dates. It exposes record details only through the same property permissions and does not trigger an action.

## Verification and limits

The current Edge rehearsal checks missing periods, metric tables, selected month navigation, due-date drilldown and mobile page overflow. The full application suite includes report and financial projection tests. Live customer close, owner approval of source balances, exports for all supported scopes and two independent monthly closes remain external acceptance gates.
