# v0.9.5 Connect and collections — Slice 04

**Status:** deployed as `0.9.5-0763ea1` on 4 December 2026. Production cutover evidence is recorded in [the deployment log](../PRODUCTION_DEPLOYMENT.md). This slice does not configure or send SMS and does not schedule campaigns.

**Source implementation commit:** `0763ea1b3ef9b4543a0e243898245eecca017e85` on `refactor/v0.9.5-experience`.

## What changed

- Operators and managers can compose a property-scoped portal broadcast from the Communications workspace. Built-in English/Kiswahili templates and a constrained custom template accept only approved recipient variables. Audience filters include current property/unit and tenancy state; the server rejects recipients from another property.
- The operator previews each eligible and excluded tenancy, exact rendered message, current balance eligibility, and the recipient account count before an explicit confirmation. Preview snapshots include current account access and book state. A changed access grant, balance or dispute invalidates the preview and requires a refreshed preview. A campaign can be confirmed only once, and duplicate or concurrent confirmation cannot duplicate portal delivery.
- A delivered campaign creates one private portal notice for each intended tenancy and alerts only the accounts currently authorised for that tenancy. Tenant projections contain only their own notices and follow-ups. Campaign list and recipient detail are staff-only and property-scoped.
- Campaign reporting distinguishes intended, eligible, excluded, portal delivered, read/unread, and per-device push queued/accepted/failed/expired. Push carries generic text and an opaque alert ID. Provider acceptance is not reported as display, delivery to a person, or read.
- An audited payment-promise workflow records the tenancy/bill, promised amount and date, assigned follow-up, due date and contact/visit history. Missed, fulfilled, revised and cancelled outcomes are explicit. Fulfilment is checked against an approved receipt allocation for the same tenancy and bill. A promise never changes a bill, payment, allocation or balance.
- The Communications and integrations screens say that SMS has no approved provider, zero messages are sent and no charges are made. Campaign scheduling is visibly unavailable. Campaign recipient batches are capped at 40.
- The push delivery outbox records provider outcomes per device and campaign, while preserving the existing generic push payload and retry bounds.

## Persistence and migration

Migration [`0008_connect_campaigns.sql`](../../drizzle/0008_connect_campaigns.sql) adds campaign, per-tenancy recipient, attempt and per-device push delivery tables; it adds nullable campaign/recipient references to the existing push-job table. SQLite schema `user_version` advances from 8 to 9. The Drizzle migration journal and local SQLite migration list both include version 9. Existing accounts, grants, properties, operations, books, receipts and push subscriptions are not rewritten. Promises use the existing revisioned per-property operations record and audit event.

The change is additive. The previous application ignores the new tables and nullable columns, so a code rollback can restore the previous release while retaining schema version 9 and all existing data. Do not roll back or restore the production database to remove this migration. If a later release writes a schema the previous application cannot read, use a forward fix.

## Safety boundaries

- Portal delivery is committed in the same SQLite transaction as campaign state. SMS attempts are not created because the provider is unavailable. No production campaign was sent during implementation or release checks.
- Financial templates use current issued-book balances and suppress disputed amounts. Access and book revisions are rechecked at preview/confirmation. Announcements do not require arrears.
- Campaign records, metrics, alerts and promise history remain property- and role-scoped. Tenant promise projections omit staff notes, assignees and contact history. Caretaker follow-up access is limited to assigned visits and does not reveal amounts.
- Scheduling is unimplemented and disabled because no durable scheduler has been verified. Browser state is not the source for campaigns, push outcome or promise records.

## Local verification

Environment: Windows, Node.js 26.5.0, npm 11.17.0, Microsoft Edge; isolated SQLite and fictional accounts.

| Check | Result |
| --- | --- |
| `npm run verify` | 64 tests passed, production build passed, compiled application smoke passed |
| `npm run test:e2e` | 9 Microsoft Edge scenarios passed, including bounded broadcast preview and explicit private portal delivery |
| `npm audit --audit-level=low` | 0 vulnerabilities |
| Campaign integration | Private notices, tenancy/account counts, read counts, access revalidation, cross-property rejection, invalid tokens, stale preview and concurrent confirmation covered |
| Push integration | Generic outbox payload and queued/accepted/failed/expired device outcome covered; provider acceptance distinguished from read |
| Promise integration | Scope, audit, assignment, private staff notes, revision/cancellation, verified receipt matching and unchanged bill balance covered |

The verification does not send to real tenants. The full release gate does not include a durable scheduler, live SMS, installed Android cold-start, physical device notification receipt, or real tenant participation. Those scenarios remain open and are not claimed as passed.

## Acceptance map

The refactor acceptance tracker records each `CO-001`–`CO-020` scenario as Pass, Partial or Not run. Pass applies only to the exercised automated/local behavior. Individual visible-recipient selection, mixed account/tenancy combinations, external partial-delivery retries, the scheduler, live provider delivery and installed Android PWA acceptance remain partial or not run where indicated.

