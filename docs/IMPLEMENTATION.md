# HOUZEY ERP engineering and release guide

Version 0.9.5. The active production release and remaining acceptance gates are in the [release handoff](RELEASE_CANDIDATE.md). The [interface guide](UI_UX_REFACTOR.md), [interaction contracts](INTERACTION_SYSTEM.md), [insights](INSIGHTS.md), [communications](COMMUNICATIONS.md) and [collections follow-up](COLLECTIONS_FOLLOWUP.md) describe the current experience. The [account access runbook](ACCOUNT_ACCESS.md) covers standalone phone sign-in, recovery, audit and deployment. The [finance and operations handoff](FINANCE_RELEASE.md) covers finance commands, reconciliation, attachments, reports and backup.

## Application layout

| Path | Responsibility |
| --- | --- |
| `src/App.jsx` | Signed-in workspace navigation, record routes and shared dialogs |
| `src/features/` | Property and tenancy registers, month-end books, portfolio work, documents, operations and portals |
| `server/runtime.mjs` | Common request dispatch, identity mapping, readiness and prior bookmark redirect |
| `server/http.mjs` | Versioned API, same-origin JSON writes and standard error responses |
| `server/auth/` | Standalone phone sign-in, scoped account administration, recovery and session state |
| `server/properties.mjs`, `server/review-queue.mjs` | Scoped property records, issued roster projection and role-aware next actions |
| `server/operations/` | Property entitlements, operational transitions, portal projections, inbox, work and portfolio reporting |
| `server/books/` | Validated intake, accounting projection, command rules, immutable financial events and rollover |
| `server/db/`, `drizzle/` | Local SQLite adapter and forward-only SQLite/D1 migrations |
| `shared/` | API paths, help content and shared finance calculations |
| `scripts/`, `tests/` | Build, loopback launch, compiled smoke check and application tests |

The server is the source for position balances, actions, approved documents and learning progress. The client renders server data and submits commands with a reviewed version. Static output packages only the application client and the Worker. The hosted deployment binds the existing D1 database as `DB`.

## Property identity and existing books

A property record has its own UUID, operator and operating setup. The setup covers the property code, authority, beneficiary, account aliases, mode and management fee. The operator can correct setup until its first reporting book is opened. The first book uses that reviewed version. Creating it and its initial membership and event is one database batch. Subsequent books come from approved month-end rollover. The unique property/period index protects newly linked months.

`0002_properties.sql` adds `erp_property` and a nullable property key on existing books. A v0.4 book resolves to the root of its rollover chain. Each independent legacy book starts its own property identity, even if a different chain has the same display code. Reads group legacy books from their metadata. The next authorised rollover materialises a property record and links the successor in the same transaction. Older books continue to resolve through their root key. Existing evidence URLs, book IDs and approved digests are readable through the same handlers.

The filed unit and tenancy register is a projection of the latest issued rent roll in the books accessible to that user. Changes appear after normal rent-roll review and issue in the relevant month. A source link goes to the book and original CSV. Reviewer grants apply per book. Property detail, count, register, queue and downloads observe those grants independently.

The editable operational register lives beside the filed projection. Import the latest issued rent roll once to preserve its source IDs. Subsequent changes maintain effective dates and stable tenancy IDs. Generate a new canonical CSV for a specific reporting month and stage it through the normal versioned book command.

## Working API

The application client uses `/api/v1`. Existing `/api/pilot` calls reach the same handlers. Paths below are relative to `/api/v1`.

| Method and path | Purpose |
| --- | --- |
| `GET /session` | Current application account |
| `GET /properties` | Properties available through ownership or book access |
| `POST /properties` | Create a property using an idempotency key |
| `GET /properties/{id}` | Operating setup, scoped books and issued register |
| `PUT /properties/{id}` | Correct pre-book setup with `{ version, input }` |
| `POST /properties/{id}/books` | Open the first reporting month with `{ version, period }` and an idempotency key |
| `GET /books`, `GET /books/{id}` | Scoped summaries and current book, version, role, proof and audit |
| `POST /books` | Compatibility creation for integrations that supply property setup and period together |
| `POST /books/{id}/commands/{action}` | Versioned finance or reviewer mutation with `{ version, input }` and an idempotency key |
| `GET /books/{id}/evidence/{eventId}` | Download the exact source file after checking current book access |
| `GET /work-queue` | Live tasks from book workflows and submitted agency procedures |
| `GET /workspace` | Properties, roles, work and recipient alerts for the current account |
| `GET /portfolio?period=YYYY-MM&property={id}` | Scoped reporting, document index, period choices and graphs’ underlying values |
| `GET /properties/{id}/operations` | Role-projected property workspace and approved portal records |
| `POST /properties/{id}/operations/{action}` | Operational mutation with `{version,input}` and `Idempotency-Key` |
| `GET /properties/{id}/operations/rent-roll?period=YYYY-MM` | Generated canonical bill-run input for operator or finance preparation |
| `POST /properties/{id}/operations/collection-migration-preview` | Read-only, role-checked preview of effective-dated structured-reference changes |
| `GET /search?q=…` | Scoped books, issued bills, approved receipts, evidence and permitted operational records |
| `GET /learning`, `POST /learning` | Personal guide, setup and walkthrough progress |
| `GET /books/{id}/procedures`, `POST /books/{id}/procedures[/recordId]` | Agency procedure reads, draft creation and versioned review actions |

Property setup uses `property`, `propertyCode`, `mode`, `operator`, `owner` and integer `feeBps`. `mandate`, `bankAlias` and `paybillAlias` can be blank during property registration. All three are required to open the first book. The first book period is `YYYY-MM`. All money amounts in finance requests are integer KES minor units.

Collection instructions are versioned operations data. `collection-propose` and `collection-review` manage channel/account settings; `collection-reference-propose` and the reviewer action manage per-tenancy overrides; `collection-migration-propose` submits the digest-bound preview for independent approval. New structured tenancies use the server-side `{account_prefix}#{building_code}{house_number}` generator. Issued books snapshot the destination at billing due date; later setting changes do not rewrite bills or receipts. Statement references preserve their raw value and only nominate an exact, unique, date-effective tenancy candidate. A review is still required before posting. Shared account keys scope duplicate checks across properties without exposing bank account details to tenants.

Book actions include `rent-roll`, `archive-rent-roll`, `issue-bills`, `paybill`, `bank`, `record-statement-row`, `assign-payment`, `apply-held-credit`, `remove-credit-application`, `prepare-close`, `return-close`, `approve-close`, `confirm-payout`, `add-reviewer`, `remove-reviewer` and `start-next-month`. Issue and close approvals check the actor and workflow stage. Close approval also checks the reviewed snapshot digest. [Rollover details](ROLLOVER.md)

Use same-origin JSON writes. Reuse the `Idempotency-Key` on uncertain create or command outcomes. A different payload with a used key returns `409`. A stale version also returns `409`. In that case, refresh and verify the current revision before submitting a new action. Scope checks return `404` for unavailable records and `403` for a disallowed action on a visible record.

## Verify and release

1. Install from the lockfile and run `npm run verify`. The smoke check verifies the compiled app, auth boundary, routes, property creation, first book, separate reviewer, work queue and issued register.
2. Use `npm run dev` for browser checks with the normal API and a test database. `npm start` uses the compiled Worker and the same local database path. Keep the hosted identity boundary at Sites.
3. Review new migration files and apply them once through the deployment. Check the private release, `/live` for process health and `/ready` for database schema availability. The health endpoints disclose service state only.
4. Before changing real account grants, approve the relevant Site and book audiences. Use the isolated [Acacia run](fixtures/README.md) for a separate operator/reviewer rehearsal.
5. Back up SQLite state before planned local migration changes. Use the database provider’s recovery workflow for hosted data. Preserve the SQL journal and evidence events when rolling back application code.

## Roles, invariants and data

| Actor | Scope and actions |
| --- | --- |
| Property operator | Property setup, unit-check review, register, access and operations. Prepares monthly books. Approves book actions in owner-operated mode. |
| Property manager | Units and unit-check review, tenancy lifecycle, maintenance, teams, notices and expense requests for the assigned property. |
| Front desk | Unit-check drafts and submissions, tenancy lifecycle, repair intake, team and notices, payment evidence and printable bill and receipt extracts for the property. |
| Finance preparer | Property-scoped book preparation, reconciliation, payment enquiries and expense review. |
| Independent finance reviewer | Explicit agency book membership. Reviews issue and close prepared by other accounts, approves external payout evidence and reviews procedures. This explicit book role takes precedence over finance-preparer access. |
| Tenant | One officer-verified tenancy key. Issued bills and approved receipts, current protected position, own repair requests and enquiries, and delivered notices. |
| Property owner or delegated owner | Published statement figures and confirmed remittance activity for the assigned property. |
| Caretaker | Assigned units and related jobs, field notes and internal threads. Revoking units removes their jobs from that account’s field view. |

Property grants use trusted signed-in account IDs, property IDs and explicit entitlements. A grant activates only after an operator action and revocation is checked with the next authorised read or mutation. Signed-in participants and recipients are rechecked on every thread, notification and portal read. Files require current book access. Sensitive values are selected on the server before records are returned. Tenant-visible repair updates and internal notes use separate fields.

`0003_operations.sql` adds a versioned property workspace with its own event log. Unit and lease, repair, expense, grant, alert and communication transitions use optimistic revisions. A successful command and its audit event are saved in one batch. An identical retry returns its prior outcome. Requests under the same idempotency key with another payload return `409`. Each property’s operations snapshot has a 1.5 MB application limit so writes fail before the storage boundary.

The accounting engine continues to read canonical CSVs, verified openings and scoped allocation commands. Manual transcription keeps source references for prior rows. Refund and reversal debits are tied to verified external cash evidence. A reversal restores allocations and references the original transaction and source. A posted book stays immutable. Linked months carry recent reversible receipt details with originating book and source IDs. Older carried candidates are retained within 185 days of the next period start. An immediate prior receipt is added when its successor opens. Credits can be applied only against available protected credit and outstanding bills. Books cannot close with unexplained cash, negative protected utility funds, over-refunds or unfunded reversals.

## Operational command groups

| Group | Commands |
| --- | --- |
| Property register | `unit-save`, `import-register`, `lease-create`, `lease-renew`, `lease-move-out`, `move-out-review` |
| Unit checks | `census-save`, `census-submit`, `census-return`, `census-publish`, `census-discard` |
| Checklists | `checklist-create`, `checklist-stop`, `checklist-save`, `checklist-submit`, `checklist-review` |
| Meter readings | `meter-submit`, `meter-review` |
| Access | `draft-grant`, `grant-activate`, `grant-revoke`, `grant-assign-units`, `settings-save` |
| Maintenance | `repair-create`, `repair-update`, `field-note` |
| Finance operations | `payment-enquiry`, `payment-evidence`, `payment-decision`, `expense-create`, `expense-decision`, `expense-resubmit` |
| Caretaker spending | `spend-request`, `spend-review`, `spend-resubmit`, `spend-incur`, `spend-verify` |
| Manual receiving configuration | `collection-propose`, `collection-review` |
| Communications | `thread-create`, `thread-reply`, `thread-read`, `notice-draft`, `notice-send`, `alert-read` |

Unit checks live in the property operation snapshot with their review history. `GET /properties/{id}/operations` returns the records visible to the caller. Drafts are visible to their authors. Reviewers can see submitted checks and send back corrections or publish the unit. Work queue and in-app alerts link to the record. The stable unit key is property, block and unit label, with an optional floor for locating the unit. An existing tenancy remains authoritative for billing. A unit without eligible lease terms enters the register-generated rent draft as vacant only when the draft has a known vacant status and usual rent. The draft source records the number held out.

`0004_owner_operations.sql` adds tables for source CSV imports, checklist schedules and dated runs, and meter readings. Writes to these tables run in the same database batch as the property revision and audit record. A stale revision leaves the database batch unchanged. The original CSV is private to authorised register operators and managers. Independent collection reviews and caretaker expense decisions use the existing scoped property operation record and notification log.

### Owner-operator request contracts

Paths below use the `/api/v1` prefix. Each write uses the signed-in workspace origin. Commands take the current `version`, structured `input` and an `Idempotency-Key` header.

| Request | Contract |
| --- | --- |
| `POST /properties/{id}/operations/register-preview` | Accepts `name`, `period` and `csv`. Returns row changes, validation issues, source checksum and the current property revision. The request previews without writing. |
| `POST /properties/{id}/operations/import-register` | With the CSV, send the previously returned `previewHash` and revision. A valid import archives the original source and adds verified records once. Omit CSV only when importing the already issued register from a book. |
| `GET /properties/{id}/register-imports/{importId}` | Returns a private attachment for an authorised operator or manager. |
| `GET /properties/{id}/operations` | Includes role-scoped checklists, readings, spending requests and payment-channel views. The tenant receives its approved destination and candidate PayBill names for payment enquiries. |
| `GET /workspace` | Supplies assigned review and field tasks with property and record links, and unread notification state. |

Recurring windows are evaluated in Nairobi time from one-time, daily or weekly schedules. The active view includes the previous four weeks and the next week, future schedule starts, and older work already in progress or awaiting review. Each submitted window has one database identity. A checklist failure and linked repair commit together.

Readings preserve thousandths of the physical unit. A prior approved reading sets the next starting value. A replacement uses a new meter ID. An approved billing policy can use verified preceding-month usage to generate charges. Caretaker estimates become invoice records after independent evidence review, then follow the ordinary bank-debit matching workflow.

The service worker caches the offline explanation and its icon. Authenticated pages, API responses and evidence use online reads. Caretakers can explicitly save limited drafts for 24 hours and retry in the signed-in app with the saved revision and idempotency key. Current property grants are checked on sync.

## Deploy, upgrade and recover

For a fresh release, build with `npm run verify`. Keep `drizzle/` and `drizzle/meta/_journal.json` in the deployment package. The hosted application targets a private Site with `DB` bound to its D1 database. The Worker entry point is `dist/server/index.js`. Run the compiled build locally using `npm start`, or run the multi-account fixture with `npm run rehearse`.

The local adapter applies forward migrations according to SQLite `user_version`. Use the encrypted [local snapshot and restore commands](FINANCE_RELEASE.md#local-encrypted-snapshot-and-restore) and rehearse recovery at a separate path set by `HOUZEY_LOCAL_DB`. For hosted releases, preserve the database binding and access audience. Verify `/ready` after migrations and sign in using the intended property and reviewer accounts. Recover through the database provider’s snapshot workflow. Keep applied migrations and all approved book, payment and source records when rolling back application code.

For daily checks use the [operator guide](OPERATOR_GUIDE.md), the [Acacia fixtures](fixtures/README.md), and the [workflow coverage](WORKFLOW_COVERAGE.md). The original product research and wider contract remain in the [design reference](design-reference/README.md).
