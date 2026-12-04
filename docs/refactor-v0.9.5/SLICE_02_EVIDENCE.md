# v0.9.5 Slice 02: Experience and tenant workflows

**Status:** implemented and locally verified on 4 December 2026 in the isolated `refactor/v0.9.5-experience` candidate. Slice commit: `05ce952` (`feat(experience): complete tenant workflows and shared interactions`). Slice 03 is a separate commit. Both slices are present in deployed release `0.9.5-3c188ac`; live authenticated owner/tenant acceptance remains open.

## Delivered behavior

- Tenant accounts with several property or role memberships resolve an explicit authorized membership; tenant data remains scoped to the selected tenancy. The interface does not choose a tenant grant by array order.
- The mobile tenant bottom bar keeps four primary destinations (Rent, History, Statements and Help). Notices open from the application header, recent-notice links and authorized deep links; desktop also has a Notices tab. Notice records are separate from payment history.
- Interface language is stored per signed-in account, with a read fallback for the older account-and-property preference key. Changing the interface language does not edit the property's tenant communication language.
- Tenant Rent uses the server finance projection for verified balance and applied amounts. The due label and elapsed-time bar use canonical issue/due dates; payment progress is independent of the due-date clock. Additional outstanding bills can be expanded. Pending payment enquiries are clearly identified as unverified and do not change the displayed balance.
- History separates verified receipt records from payment enquiries and retains receipt print actions. Statements use the server statement projection and retain period filtering, CSV and print output. Help links to the tenant guide and the existing repair, payment-enquiry and bill-dispute commands.
- Notification-center mark-all is persisted by the server and scoped to the signed-in account. Existing opaque notification links continue to resolve scoped tenant notices.
- No schema migration, provider adapter, financial posting rule or production data was changed for this slice.

## Verification

Environment: Windows, Node.js 26.5.0, npm 11.17.0, Microsoft Edge, isolated fictional phone rehearsal.

| Command | Result |
| --- | --- |
| `npm run verify` | Passed: 61 Node tests, production build and compiled application smoke checks. |
| `npm run test:e2e` | Passed: 7 Edge scenarios. Includes mobile tenant notice/deep-link/history/statement/help and property/language switching. |
| `npm audit --audit-level=low` | Passed: zero vulnerabilities. |
| Focused Edge run for tenant, analytics-table and due-bucket paths | Passed: 3 scenarios. |

The production bundle is 527.94 kB minified and emits Vite's existing 500 kB entry-chunk warning. The verification is local and does not establish Android/iOS keyboard behavior, screen-reader or 200% zoom usability, real tenant sign-off, or production authorization acceptance. The corresponding acceptance rows remain Partial or Not run unless the tracker records specific evidence.

## Data, security and rollback

Tenant statements, receipt identities and balances remain server projections. Membership is revalidated on reads and mutations. Notice deep links carry opaque alert identifiers; the server resolves them against current membership scope. The new bill list and due indicators are read-only. No production database or service was touched.

Rollback is a source rollback of this branch to its Slice 01 base (`4e508d754c28810f0f731b28726ef1cd23e8e7ca`); no migration or persisted financial record rollback is required. The original checkout remains on `main`.
