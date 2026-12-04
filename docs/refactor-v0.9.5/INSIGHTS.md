# HOUZEY v0.9.5 Slice 03: Insights and operational intelligence

**Status:** implemented and locally verified in commit `8bdc328b08abcee81cee82349b3f56ef07370f71`, pushed on `refactor/v0.9.5-experience`, and deployed on 4 December 2026 as release `0.9.5-3c188ac`. This evidence is not owner sign-off or full accessibility acceptance.

## Delivered behavior

- `GET /api/v1/portfolio` supplies report values from authorised books and persisted property operations. No browser-side finance ledger or synthetic operational figures were added.
- The management dashboard shows issued charges, verified rent applied, outstanding and overdue balances, protected funds, comparable rent coverage, due-date buckets, live occupancy, work counts, recent activity, lease terms ending within 60 days, and a unit map with actual block/floor/unit metadata.
- The rent coverage percentage compares verified allocations against rent issued in the selected month. It is unavailable when rent has not been issued or any accessible book lacks proof. Historical arrears allocations are excluded from this comparison.
- The report trend always covers the selected book month and preceding eleven months. Months without issued proof are displayed as unavailable, with no fabricated zero. Partial book proof is identified.
- Collections reporting distinguishes receipt cash movement by value date from rent allocations recorded by book month. Receipt corrections are shown as negative movements on their recorded dates. Deposit, utility, and unallocated cash are not labelled rent.
- Current-period property bars compare rent and utility issued with verified allocation to those bills. Allocations against earlier arrears are excluded. Repair debits, outstanding-by-property, due urgency, arrears ageing, channel, account, occupancy, and owner-statement reports remain linked to the existing scoped records.
- Unit heatmap views include activity, occupancy, rent status, lease expiry, maintenance condition, open repairs, meter-reading follow-up, checklists, and inspection condition. Payment state and lease expiry are emitted only for authorised operator/finance and operator/manager memberships respectively. Tenant identities are not projected.
- Caretaker Today presents scoped repairs, checklist work, meter-reading reviews, expense follow-up, unread team messages, assigned unit count, and local draft state. It exposes no finance approval or ledger actions.
- Chart tables, CSV, print actions and selection controls are read-only. Monthly selections change the report period; due-bucket selections filter existing report rows; unit selection opens the scoped unit register.

## Metric definitions

All money is projected as integer KES minor units and formatted by the client. `asOf` is the selected month end for a historical month and today's Nairobi date for the current month.

| Measure | Source and basis | Period and treatment | Access and destination |
| --- | --- | --- | --- |
| Issued charges | Issued-book proof and bill register | Selected book month; original issued amount | Accessible books; bill/document view |
| Verified receipts | `proof.totals.received` plus verified unallocated funds | Selected book month; corrections retain their recorded dates | Accessible books; receipt and account reconciliation |
| Rent allocations trend | `proof.totals.rent` | Book month; allocation entries in that book period, including recorded correction effects; not cash by bank date | Accessible books; selecting a month changes the report period |
| Rent coverage | Issued current-period rent and proof allocations matched to those bill IDs | Selected month; excludes prior-period arrears, utility, deposit and unallocated amounts | Accessible report scope; supporting book and rent-roll rows |
| Utility allocations | Current-period issued utility and proof allocation matched to current bill IDs | Selected month; excludes prior arrears | Accessible books; property drilldown |
| Outstanding and overdue | Proof outstanding bills, original due dates and approved adjustments | Selected month and `asOf`; disputed amounts remain included and are flagged | Accessible books; due buckets and bill detail |
| Receipt movement | Receipt gross amount by value date; reversal amount as a negative movement | Selected reporting period; no daily zeroes inferred | Accessible books; date table, CSV and print |
| Maintenance paid | Absolute repair debit total from issued-book proof | Selected month; only recorded repair debits, not an estimate of future maintenance | Accessible books; linked reconciliation evidence where available |
| Occupancy and work | Active tenancy terms, recorded unit census, repair, checklist and meter projections | Live Nairobi date; unknown census remains unknown | Authorised staff context; unit register and scoped work views |
| Lease expiry | Active lease term and its recorded end date | Live Nairobi date; terms through 60 days are shown | Operator and manager only; authorised tenancy view |
| Unit rent status | Issued bill proof, verified application, enquiry/dispute flags and due date | Selected bill month with live review flags | Operator and finance only; no tenant names or contact details |

## Security, persistence and rollback

- Portfolio books retain the existing server access query. Unit operations are reloaded for a specific active staff membership before projection. Property scope is applied on the server.
- Desk, caretaker and tenant projections omit unit rent and due status. Lease expiry is restricted to operator and manager. Tenant projections contain no unit heatmap rows.
- No schema migration, provider configuration, financial posting rule, production record or private tenant fixture was added.
- Rollback is a code release rollback to the previous release symlink. No data migration is required for this slice; retain the production SQLite database and do not restore a code snapshot over it.

## Local verification

Environment: Windows, Node.js 26.5.0, npm 11.17.0, Microsoft Edge, isolated SQLite rehearsals.

| Check | Result |
| --- | --- |
| `npm run verify` | Passed: 61 Node tests, production client/worker build, and compiled smoke checks. |
| `npm run test:e2e` | Passed: 8 Edge scenarios, including due-bucket drilldown, chart table/missing-period behavior, lease-expiry mode, caretaker summary, tenant workflows and responsive widths through 320px. |
| `npm audit --audit-level=low` | Passed: zero vulnerabilities. |
| `git diff --check` | Passed before the slice commit. |

The client bundle is 538.39 kB minified and Vite reports its existing 500 kB entry-chunk warning. Browser checks do not constitute keyboard-only, screen-reader, 200% zoom, Firefox/WebKit, or physical Android/iOS acceptance. IN-008 through IN-013 remain Partial where full CSV-to-ledger reconciliation, extreme-value matrices, every heatmap state, all drilldowns, printable layout and assistive-technology review remain open. KCB, SMS, device push delivery, real records, and two real monthly closes are not exercised by this slice.

## Production cutover

Release `0.9.5-3c188ac` is active at `/opt/houzey/current`; its exact archive SHA-256 is `b1cd52f1314ee7d90b9f6a51012f17c74276f39ecf0d94ace200e69c20f91f69`. The full release and routing evidence is in [Production deployment](../../PRODUCTION_DEPLOYMENT.md#production-release). The cutover changed only the Houzey current-release symlink and `houzey.service`; it did not change the schema, Nginx, DNS or other services. The schema 8 production database and account/property counts passed integrity checks before and after. The 0.9.4 release remains available for code rollback.

Public HTTPS, TLS verification, HTTP-to-HTTPS redirect, health/readiness, anonymous account status, shell, JavaScript, CSS, manifest, service worker and offline page passed. Public files byte-match the verified release. The account status reports `needsSetup: false`; no authenticated production session was used, so owner and tenant browser flows are not claimed as live-verified. Automated fictional-account tests remain the authenticated workflow evidence.
