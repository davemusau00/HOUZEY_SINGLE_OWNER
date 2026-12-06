# HOUZEY ERP Help Center, onboarding, procedures and workspace search

Version 0.6 · Implementation and maintenance guide

The working desk includes a searchable manual, first-run orientation, role tours, reconciliation help links, agency procedures and membership-scoped record search. Tenant help explains payment and repair follow-up, notice language and searchable switching among authorized property and tenancy contexts. The [operator guide](OPERATOR_GUIDE.md) covers daily use and the isolated Acacia rehearsal. This document covers implementation, state, verification and handover.

## Design decisions and KKA references

The design review used KKA `main` at `de743ac8b51a92ca01efd316dc6d1e8f09f2a964`. HOUZEY uses its existing React desk, authenticated Worker and D1/SQLite store.

| KKA pattern | HOUZEY implementation |
|---|---|
| Manual chapters that include prerequisites, steps, saved state and evidence | Versioned articles cover property books, tenancy, maintenance, account access, communications and finance handoffs, plus FAQs. The settlement and rollover articles link to the related book sections. [KKA Help Center](https://github.com/davemusau00/KKA/blob/de743ac8b51a92ca01efd316dc6d1e8f09f2a964/apps/web/src/components/help/HelpCenterWorkspace.tsx#L616-L682) |
| Role-track steps linked to rendered controls | Three resumable role tours with a docked instruction card, visible section outline, and a guide fallback when the workflow stage has yet to expose a control. [KKA tour engine](https://github.com/davemusau00/KKA/blob/de743ac8b51a92ca01efd316dc6d1e8f09f2a964/apps/web/src/components/onboarding/GuidedTourEngine.tsx#L257-L319) |
| Onboarding stored per signed-in user | Three orientation steps, 24-hour postponement and idempotent guide completion. Progress uses named item IDs and content versions. [KKA onboarding state](https://github.com/davemusau00/KKA/blob/de743ac8b51a92ca01efd316dc6d1e8f09f2a964/apps/api/src/modules/auth/auth.service.ts#L159-L229) |
| Team procedures move through review and publication | Agency operators draft procedures inside a property book. Assigned finance reviewers return or publish them. A working revision retains its previous live publication until the replacement is approved. [KKA Knowledge](https://github.com/davemusau00/KKA/blob/de743ac8b51a92ca01efd316dc6d1e8f09f2a964/apps/api/src/modules/knowledge/knowledge.service.ts#L96-L123) |
| Record search uses the same grants as regular workspace reads | Search checks book membership or finance preparation access before inspecting issued documents, and property role or thread participation before inspecting operational records. Selecting a result reopens the book from the server. [KKA scoped search](https://github.com/davemusau00/KKA/blob/de743ac8b51a92ca01efd316dc6d1e8f09f2a964/apps/api/src/modules/search/search.service.ts#L10-L55) |

## Source map

| Concern | Files | Responsibilities |
|---|---|---|
| Guide catalogue and tours | [`shared/help-content.mjs`](../shared/help-content.mjs) | Article IDs and versions, instructional fields, keywords, FAQs, step titles and book section targets |
| Desk entry and Help Center | [`src/App.jsx`](../src/App.jsx), [`src/features/books/HelpCenter.jsx`](../src/features/books/HelpCenter.jsx) | Desk tools, contextual articles, search within help, orientation, role recommendation, tour instructions and focus return |
| Book anchors and blocker guidance | [`src/features/books/BookView.jsx`](../src/features/books/BookView.jsx), [`server/books/accounting.mjs`](../server/books/accounting.mjs), [`server/books/commands.mjs`](../server/books/commands.mjs) | Section focus, mapped guidance, and a live `blockerCodes` array alongside the working book view |
| Learning state | [`server/learning.mjs`](../server/learning.mjs) | Account scope, version and step checks, monotonic progress and postponement |
| Procedure editor and review | [`src/features/books/ProcedurePanel.jsx`](../src/features/books/ProcedurePanel.jsx), [`server/procedures.mjs`](../server/procedures.mjs) | Published and review views, server-enforced transitions, optimistic revision and retained publication |
| Search and HTTP boundary | [`src/features/books/SearchDialog.jsx`](../src/features/books/SearchDialog.jsx), [`server/search.mjs`](../server/search.mjs), [`server/http.mjs`](../server/http.mjs) | Debounced query, bounded results, signed-in scope, rechecked record navigation and private responses |
| Schema and tests | [`drizzle/0001_pilot_help.sql`](../drizzle/0001_pilot_help.sql), [`server/db/sqlite.mjs`](../server/db/sqlite.mjs), [`tests/finance.test.mjs`](../tests/finance.test.mjs) | Additive D1 schema, transactional local migration, API and finance regressions |

## Guide and tour maintenance

`shared/help-content.mjs` is the shared source for guide text and valid progress keys. Keep each article’s `id` stable when reorganising or rewording the manual. Increment its `version` for a material workflow change that should be read again. Do the same for tours when changing the meaning or ordering of steps. Previous readings are retained in the database and the API returns current versions. Keep names in the article steps aligned with the visible form controls.

| Guide ID | Current target | Article scope |
|---|---|---|
| `set-up-book` | `property-setup`, or `first-book` from the property detail | Mode, mandate, aliases, zero opening balances and reviewer access |
| `issue-rent` | `rent-roll` | Source validation and issue approvals |
| `import-statements` | `reconciliation` | UTF-8 imports and external balances |
| `resolve-reconciliation` | `reconciliation` | Review of unmatched movements, cash and protected balances |
| `reconcile-paybill` | `reconciliation` | Paired transfer ID, equal sides and clearing by cutoff |
| `approve-close` | `close` | Prepare, return, approve and export |
| `confirm-payout` | `remittance` | Evidence of the exact external owner debit after cutoff |
| `start-next-month` | `next-month`, or `opening` in the successor | Opening balances and payout evidence by value date |
| `configure-paybill` | `ops-settings` | Independent channel review, structured reference format, effective-dated bulk preview and shared account keys |

The PayBill guide is version 2. It documents the structured reference candidate and requires operators to preserve registered house numbers, leave a new structured channel unassigned, review migration previews and confirm exact tenant instructions. The live Slice 04 deployment does not yet contain this candidate workflow.

The book view adds `blockerCodes` in the same order as `proof.blockers`. Existing readable messages remain the API details for finance errors. The projection emits stable codes for missing statements, settlement mismatch, uncleared PayBill, tenancy reference, negative cash, fee or repair exceptions, closing balance differences and protected-cash tie-out. Statement, settlement and uncleared PayBill cases open their specific guide. Other blockers open the general reconciliation article. An unknown code opens general reconciliation guidance. Codes are computed for the current view outside the proof snapshot, which preserves the shape and digest of approved records.

A tour step contains a visible title, an instruction, a guide ID and a section ID. The selected book informs the recommended track. To highlight a section the card checks that a book is open under the corresponding operating mode and role and that the target is present. Lower-stage books and users without a matching book can still read all instructions. The card opens a collapsed disclosure when jumping to it. Modal focus is trapped by the native dialog, the context is retained when reading help, and `Esc` closes the active modal or exits the tour.

## Data and authorisation

### Personal learning state

`pilot_learning` stores `subject`, `item_key`, `version`, `position`, `completed` and `snoozed_until`. The primary key is the signed-in subject, named item and version. `position` is zero-based. For tours and orientation it is the furthest reached step. Guide completion uses position zero. A single upsert uses `max` for position and completion, so a retry or older tab cannot roll them back. A completed introduction clears the reminder. Reading progress creates no row.

An unfinished orientation displays a first-run prompt. Postponing sets a server-generated 24-hour timestamp. The orientation remains available from **Help → Tours**. Selecting **Back** allows rereading while the server retains the furthest position. Replaying a completed track opens its first step. Learning state stores no payment or book decisions. Authentication still applies to reading or recording personal progress.

### Agency procedures

`pilot_procedure` is keyed by `book_id` and `id`. It stores editable `title` and `body`, a revision counter, status, update time, a return note and the latest published title, body and time. The procedure body is rendered as plain text. A book’s finances and evidence use their existing revision and immutable events independently.

```mermaid
stateDiagram-v2
  [*] --> Draft: Create
  Draft --> Draft: Save edits
  Draft --> InReview: Send for review
  InReview --> Draft: Return with note
  InReview --> Published: Publish
  Published --> Draft: Start revision
```

| Action | Required active book role | Source state | Result |
|---|---|---|---|
| `create` | Agency operator | New ID | Draft at revision 0 |
| `save` | Agency operator | Draft | Updated draft and incremented revision |
| `submit` | Agency operator | Draft | In review |
| `return` | Assigned finance reviewer | In review | Draft with required correction note |
| `publish` | Assigned finance reviewer | In review | Published copy and time set from the reviewed revision |
| `revise` | Agency operator | Published | Editable draft with the previous publication still readable |

Procedure reads require an agency book and current membership. Draft or submitted content is available in **Manage & review** to the operator and the assigned finance reviewers. Both roles can read **Published**. The transition query rechecks the actor’s role and the reviewed revision in the write itself. One of two competing updates succeeds and the other gets `409`. The draft form keeps the same generated ID during a retry. A repeated create with the same ID and unchanged draft returns that draft. A conflicting create is rejected.

### Record search

The SQL query builds a scope from `pilot_member.subject` and joins only those books before extracting metadata. Search uses literal case-insensitive substring matching through SQLite, bound parameters and a 30-result cap. Results contain the book ID, property, period, kind, result ID, title, detail and section. The service looks one match beyond the cap to return `more`. Results contain evidence metadata. Exact source downloads use the existing file route, which also joins current membership. Issued bills come from the issued bill set and receipts from the approved snapshot. Staged receipts and raw CSV contents stay out of results.

Authentication comes from the same request identity boundary as the working book. The API keeps `private, no-store` on search and learning responses. Mutations require the same origin and JSON content type. Opening a search result fetches the book again, so an earlier result cannot grant access after the membership is removed. A link to an older CSV still downloads from the authorised file route even when the most recent 100 activity entries omit that event.

## Working API additions

These routes belong to the signed-in `/api/v1` Worker. The design reference includes the original proposed API shapes. See the [engineering guide](IMPLEMENTATION.md) for current endpoints. Requests in the table use the working API prefix.

| Method and path | Request | Success |
|---|---|---|
| `GET /api/v1/learning` | Signed-in account | `200` array of current learning rows |
| `POST /api/v1/learning` | `{ key, version, action, position }` | `200` updated current row |
| `GET /api/v1/search?q=…` | Trimmed query of 2–80 characters | `200` with `{ results, more }` |
| `GET /api/v1/books/{book}/procedures` | Active agency book membership | `200` array of procedure records |
| `POST /api/v1/books/{book}/procedures` | `{ id, title, body }` from the operator | `201` draft |
| `POST /api/v1/books/{book}/procedures/{id}` | `{ action, revision }` and title/body or note for the applicable action | `200` updated record |

A learning row has `key`, `version`, `position`, `completed` and `snoozedUntil`. Supported actions are `advance` and `complete` for orientation or tours, `postpone` for orientation, and `complete` at position 0 for a guide. A procedure record has `id`, `revision`, `status`, `title`, `body`, `updatedAt`, `reviewNote` and `publication`. `publication` is empty until approval and then carries the published `title`, `body` and `at`. Procedure titles support 120 characters, body text 6,000 and return notes 300.

The working API uses `401` for missing identity, `403` for a disallowed role or origin, `404` for an unavailable book or procedure, `409` for a conflicting revision or learning version, and `400` or `422` for input errors. On a procedure conflict, refresh the current item before deciding whether to resubmit. The financial book’s existing idempotency keys, approved revisions and evidence downloads continue to apply to finance commands.

## Deployment and verification

1. Run `npm ci`, `npm test`, `npm run build` and `git diff --check`. The working build bundles its client and Worker into `dist/`. The same application runs in development and the compiled build.
2. Keep the migration journal and applied SQL. The local SQLite runner applies any pending migrations in a transaction on its next start.
3. In the working desk, confirm that Help and Search open on the book list and an open property book. Use `Tab`, `Esc` and the visible close buttons. Open a guide while a book is selected and confirm the return target is the same book section.
4. Replay the owner-operated Acacia fixture. Stage PayBill first, open the mismatch guide, stage Bank, verify both differences and approve. Search a bill ID, external receipt reference and source CSV. Select the results and verify the book and row. Use a narrow window to repeat Help and search with the compact toolbar.
5. On a second permitted account, open the agency practice book after the operator grants access. Check the recommendation, publication approval, return note, amendment and preserved published copy. Remove the grant and confirm that a fresh search, procedure request and CSV download no longer return the book’s records.
6. Refresh or restart and continue the same account’s saved orientation and tour step. Check from another account that its learning progress starts independently. For operational verification, the hosted database migration and the release should both be reported as complete.

The automated suite checks the v0.2 SQLite upgrade, account isolation and restart, stale learning writes, procedure revisions and revocation, receipt visibility, scope on search and downloads, and unchanged finance control totals. The loopback runner supplies one operator. Use the integration tests or two authorised hosted accounts to exercise the complete agency role split. An earlier Worker can ignore the additive tables if rolling back code. Keep stored progress and procedures for the next forward deployment.

## Current boundaries and potential improvements

| Area | Current behaviour | Potential improvement |
|---|---|---|
| Procedure scope | One agency property book and month. The operator starts new revisions there. | Reuse approved procedures across months once there is an agency or property membership model that spans books. Retain book-specific overrides. |
| Publication history | Working revision and latest publication, with a correction note on a returned draft. | Add immutable publication history, author and reviewer attribution, and explicit retire/restore actions when agency governance needs them. |
| Tour practice | Role guidance with targets in the open book. The independent reviewer requires a separate account. | Add a read-only snapshot walkthrough for single-user reviewer training if it is useful to new operators. |
| Search | Literal matching and 30 results per query, using SQLite case rules. | Add locale-aware normalisation, pagination, and an index fed from scoped book changes when usage warrants it. |
| Help coverage | The working finance pilot, linked reporting months and agency procedures. Guides are maintained in source. | Extend the manual as portal actions and support handoffs become working workflows. |

Working pilot limits continue to apply to the workflows described here. See the [project README](../README.md), the [fixture inputs](fixtures/README.md) and the [production implementation handoff](IMPLEMENTATION.md).


## Operational help in the working application

The property register, Settings, Repairs, Messages, Payments and Owner accounting offer a contextual guide. These links use the same modal and per-account completion records as finance guides. A rendered section can receive focus from its article’s return button. Each article identifies roles, inputs, steps, saved records, evidence and checks. The tenant-portal guide explains searching among grant-backed property and tenancy contexts and keeping the current scope when there are no other matches.

The tenant, owner, delegated-owner and caretaker portals have role-scoped navigation. On desktop, tenants open **Notices** from the portal tabs; on mobile, the same inbox is in the tenant navigation. Opening a notice records its read/open state, while **Mark all notices as read** changes only read state. Tenants change English/Kiswahili interface labels from **My HOUZEY account → Language**; this does not translate authored messages. **Help** inside the tenant portal contains repair, payment enquiry and eligible bill dispute flows. Use the [workflow matrix](WORKFLOW_COVERAGE.md) to map older demo wording to current entry points and to confirm which provider channels remain external.
