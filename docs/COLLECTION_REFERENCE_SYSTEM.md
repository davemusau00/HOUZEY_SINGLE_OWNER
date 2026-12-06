# P0-FIN-REF: Structured PayBill references and building routing

**Priority:** P0. **Status:** the structured-reference code is included in the active production release `0.9.5-a19789a`; actual account configuration and tenant reference migration remain pending. Local scenarios verify the coded scope on `refactor/v0.9.5-experience`. The fictional Jacaranda Court seed uses pending collection aliases and no live PayBill destination.

## Confirmed format and privacy boundary

The approved structured format is `{account_prefix}#{building_code}{house_number}`. The `#` separates the prefix from the building code; the building code and house number are concatenated without another separator. All three inputs are configured per customer. This repository does not contain a configured PayBill, prefix, building code or customer account reference. Automated fixtures use synthetic values.

House numbers are strings. Leading zeroes and approved internal punctuation are preserved. The system stores the exact external reference from statements and retains that source evidence. Uppercase comparison is used only to find candidates; it never rewrites the imported evidence. General identifiers, filenames, transaction keys and URLs keep their existing validators.

## Baseline and affected workflows

The implementation started from clean feature-branch commit `075b1d48be913301466eea81e8213e87beb22221`. Slice 04 was verified at baseline with 64 automated tests, production build and compiled smoke, and 9 Edge browser tests. The structured-reference code and subsequent tenant inbox/mobile-navigation refactor are present in active release `0.9.5-a19789a`.

| Workflow | Existing path | Baseline state | P0 change |
|---|---|---|---|
| PayBill settings and dual receiving channels | `src/features/operations/collections.jsx`, `server/operations/collections.mjs` | Lease and fixed reference modes with independent review; destination can be made default or assigned to tenancies | Add structured mode, explicit building-code records, date-effective assignment/override history, validation, preview and independent review |
| Units and tenancy onboarding | `src/features/operations/register.jsx`, `server/operations/register.mjs`, `server/operations/actions.mjs` | Unit has a display code/block; tenancy reference is manually entered | Capture a separate house number, resolve an approved channel/building code and generate the reference on the server |
| Tenant payment instructions | `src/features/operations/portal.jsx`, `server/operations/collections.mjs` | Displays current PayBill plus one combined copy-instructions action | Show scoped PayBill, exact reference, building, house and verified balance with separate exact-value copy actions and bilingual guidance |
| Rent roll, bills and historical records | `server/operations/register.mjs`, `server/books/inputs.mjs`, `server/books/accounting.mjs` | Imported rent-roll references use the general identifier validator; bills snapshot the reference | Add a collection-reference validator, preserve `#` and history, keep issued book snapshots immutable and retain lease/fixed modes |
| Receiving statements and manual allocation | `server/books/inputs.mjs`, `server/books/commands.mjs`, `server/books/accounting.mjs` | Statement evidence is stored separately; unmatched/ambiguous payments remain reviewable | Compare exact references through the shared engine and effective mapping; a match remains a candidate and never verifies or posts payment |
| Broadcast personalisation | `server/operations/campaigns.mjs`, `src/features/operations/communications.jsx` | Templates expose tenant, unit, bill and balance values | Add approved property/building/house/PayBill/reference values and revalidate the current scoped destination before financial delivery |

No SQL schema change is planned: property register and collection settings already use versioned, audited operations JSON, and issued bills/books snapshot financial values. If code review shows that indexed relational history is needed, use an additive migration and rehearse it; never rewrite issued bills or receipts.

## Component contract

### Shared reference engine

`shared/collection-reference.mjs` owns the pure reference contract:

- Validate the supported reference alphabet and length without calling the general identifier validator.
- Preserve raw imported values; provide a separate canonical comparison function that case-folds only.
- Validate explicit building codes and string house numbers, including leading zeroes and permitted internal separators.
- Accept only the approved fixed template `{account_prefix}#{building_code}{house_number}`. The settings panel displays this format read-only; unsupported bank separators cannot be configured.
- Render a preview only when the approved prefix, building code, house number and destination are present.
- Detect duplicate/ambiguous values within receiving-account and PayBill scope, including overlapping effective dates.
- Resolve the approved tenant reference for a date while retaining prior mappings for reconciliation.

No unsupported banking separator or provider behaviour is inferred. Existing lease and fixed modes remain available.

### Property and unit data

Units keep their existing identity and display labels and gain a separate optional `houseNumber`. Collection settings hold explicit code-to-existing-block records; an empty block maps to the property-level building code. A code is never derived from the display name. Code records and channel changes are maker/checker proposals with status, actor, evidence/reason and effective date.

Reference mappings retain tenancy, unit, channel, receiving account, PayBill, exact reference, building code, house number, effective interval, source (`generated`, `override` or `legacy`) and approval audit. A changed code or reference closes the prior interval and appends a new mapping. Existing term references remain valid as legacy mappings. The register remains the single property/unit/tenancy model; no duplicate property entity is introduced.

### Channel and assignment data

The existing channel retains name, PayBill, receiving-account identity, legal holder, reference mode, default state and tenancy assignments. Structured mode adds account prefix, approved template, building-code source, house-number source and effective date. Only approved/current channels produce tenant instructions. A pending or rejected proposal cannot displace current instructions. Per-tenancy channel/reference overrides carry reason, maker, reviewer and effective dates.

### Preview, proposal and application

Bulk reference changes use a read-only server preview. It returns current/proposed references, selected/excluded records, missing house numbers and conflicts, keyed to the current property revision. Submitting the proposal stores the preview digest and effective date but changes no active reference. A different authorised reviewer rechecks the digest and current property state before applying it. Application appends effective mappings and audit history; existing references and issued financial snapshots remain readable.

Manual override follows the same reviewed history path. It requires an authorised actor, reason and effective date. Destination changes notify only tenants whose current approved instructions changed.

## Original implementation plan

1. **REF-A — engine and safe comparison.** Add unit tests for template parsing/rendering, `#`, malformed separators, leading zeroes, duplicate scope, raw evidence preservation and canonical comparison. Replace only collection-reference validation sites; leave general IDs untouched. Covers REF-01/02/03/04/05/06/07/08/09/10/24/26.
2. **REF-B — explicit configuration.** Add building-code records, structured channel settings, source selectors, live preview, effective dates, primary/tenancy assignments, maker/checker transitions and no-duplicate checks. Covers REF-04/05/07/15/17/18.
3. **REF-C — onboarding and safe migration.** Save house numbers, server-generate references for new tenancies, add approved manual overrides, preview selected bulk mapping and apply only after independent review. Preserve existing references as historical mappings. Covers REF-02/03/04/05/06/16/21/23/24.
4. **REF-D — tenant and Connect surfaces.** Present current approved instructions, separate copy actions, bilingual guidance and privacy. Add allowlisted recipient-specific payment variables; preview excludes missing/unapproved destinations and reconfirms current balance/access. Covers REF-19/20/22.
5. **REF-E — finance, documentation and release evidence.** Preserve `#` in rent-roll and statement inputs/exports, use effective mappings to resolve candidates, hold ambiguity and wrong destinations for review, and run the full financial regression. Update all operator/developer/help docs and the acceptance tracker. Covers REF-10/11/12/13/14/25/26.

Every step uses fictional local fixtures, `npm test`, `npm run build`, `npm run verify`, targeted Edge flows and `git diff --check`. A statement-reference match only proposes a tenancy; existing source evidence checks, independent verification, idempotency and allocation controls remain mandatory. The implementation is not a production payment-configuration change and is not to be deployed automatically.

## Local implementation and verification

Implemented the shared collection-reference validator and server generator; explicit structured channels and building-code mapping; house-number capture; date-effective assignments, overrides and retirement; previewed bulk migration with stale-data and conflict checks; tenant-scoped instructions with separate copy actions and English/Kiswahili guidance; raw rent-roll/statement reference preservation; effective reference matching as a candidate; and Connect recipient variables. The exact approved template is fixed to `{account_prefix}#{building_code}{house_number}`.

| Check | Result |
|---|---|
| `npm run verify` | 73 unit/integration tests passed, production client and Worker built, compiled application smoke passed. |
| `npm run test:e2e` | 10 Microsoft Edge scenarios passed using the in-memory SQLite rehearsal, including structured channel review, migration review and mobile tenant instructions. |
| Browser evidence | [Structured channel settings](refactor-v0.9.5/evidence/structured-reference-settings.png) and [mobile tenant instructions](refactor-v0.9.5/evidence/tenant-payment-copy-mobile.png). |
| Schema | No SQL migration; existing versioned/audited operations and register data store settings and history. |
| Deployment | Structured-reference code and the tenant inbox/mobile-navigation changes are present in active release `0.9.5-a19789a`; no real production PayBill destination or tenant mapping was configured by this work. The owner-authorized fictional seed and snapshots are documented in [production deployment state](PRODUCTION_DEPLOYMENT.md). Jacaranda Court still has no tenant grants. |

The acceptance tracker records each REF result. REF-26 now passes: the isolated browser preview renders approved property, building, house number, PayBill and collection-reference values for the selected tenancy, while server tests verify access and eligibility are rechecked before confirmation. The browser test does not send the campaign. Live KCB onboarding, matching against actual bank statements, owner review of real account instructions, device/browser compatibility and owner acceptance remain release gates.

## Acceptance and release boundary

The 26 REF scenarios are tracked in `docs/ACCEPTANCE_TESTS.md` and `docs/refactor-v0.9.5/reference-pack/acceptance_tracker.csv`. The code is deployed, but live acceptance against a real bank destination and authenticated tenant accounts remains open. Tests do not send SMS, push or tenant messages.

Before enabling tenant-facing use, the owner must replace or independently validate the fictional walkthrough records, configure actual bank-confirmed destinations through the independent review flow and create only verified tenant access grants. The fictional payment records do not represent actual receiving transactions.
