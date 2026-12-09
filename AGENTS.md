# HOUZEY ERP v1.0 — Owner-Operator Edition
## Repository instructions for Codex and developers

**Status:** approved direction from discovery; proposed implementation contract, not evidence of shipped code.

**Target:** one paying family-owned rental business in Kenya.

**Canonical specification:** `docs/PRODUCT_AND_ENGINEERING_SPEC.md`.

**Release gate:** `docs/ACCEPTANCE_TESTS.md`.

### 0. Product reset (simple owner pilot)
The 6 December 2026 HOUZEY Simplification Specification takes precedence for everyday owner UX and delivery order. See `docs/simplification/COMBINED_02_04.md` and `docs/simplification/SLICE_01.md` for current implementation and `docs/simplification/FINANCE_DEPENDENCY.md` for the blocking financial ADR. Preserve the full original specification, safety rules and acceptance evidence below. No routine book opening/closing should be required in the final simple experience; until a tested and approved financial architecture removes that dependency, the pilot is opt-in and must disclose existing setup requirements. Never manufacture reconciliation or auto-approve a financial close. See `docs/simplification/WORKING_BASELINE.md` for cumulative development and the isolated persistent continuous repository. Do not bind its rehearsal ports to production until single-authority migration and evidence gates pass. Work in small vertical slices and verify real workflows before enabling by default.

### 1. Mission and boundaries
Build a real, persistent, mobile-first rental operating system that replaces fragmented notebooks, handwritten receipts, door-to-door payment checks and dependence on one person's bank-alert phone. Support multiple properties, family operators, caretakers and tenants, two KCB PayBill channels, manual payment reconciliation, operational checklists, expense requests, notifications and printing. Deliver the smallest coherent production product that can run two real monthly closes independently. Do not build public SaaS signup, subscription billing, agency commissions, automated owner payouts or a public marketplace in v1. Keep workspace scoping and provider interfaces extensible, without adding speculative services.

### 2. Before changing code
1. Inspect the actual repository, current branches, build scripts, dependency versions, tests, migrations, deployment and archived demo. Record current commit and baseline test output. Prior conversation reports are not current verification.
2. Inventory all existing routes/components and label working, partial, preview-only, absent or obsolete. Map each required workflow to current implementation. Preserve working finance, help, search and reporting functionality. Reuse established visual tokens and components. Never silently remove features.
3. Write an implementation plan with dependencies and small vertical slices. Use the canonical spec and acceptance IDs. Prefer extending the existing coherent stack over wholesale rewrites. Document any deviation and obtain product-owner review for financial behavior changes.
4. Run the repository's documented checks; if absent, establish reproducible install, lint, typecheck, unit, integration, E2E, build and migration commands. Never claim an unrun test passed.

### 3. Non-negotiable engineering rules
- One authoritative server-side database; local storage/IndexedDB may hold non-authoritative drafts only. No hardcoded client data, fake live callbacks, fake SMS success, browser-local financial ledgers or placeholder production buttons.
- Separate claim, verified receiving transaction, payment, allocation, journal and receipt. Use integer minor units (KES cents) or fixed precision decimals with explicit rounding; never floating-point arithmetic for money. Atomic posting, unique idempotency keys, transactional outbox and immutable corrections. No hard deletes of posted financial records.
- Both KCB collection channels configurable independently; preserve original destination and legal account holder. Never fabricate KCB endpoints, payloads, credentials, signatures or status semantics. Implement the provider adapter against approved documentation and test both accounts; use explicitly labelled fixtures only in test/sandbox.
- No financial posting based solely on SMS screenshot, payer name, amount or an unverified callback. Ambiguous receipts enter review. Do not double count transfers, duplicate callbacks or overlapping statements. Tenant payment claims never reduce actual balance before verification.
- Use server-enforced authorization with workspace/property/tenancy scope on every read, mutation, file and report. Caretakers cannot approve own expense requests or post verified payments by default. Tenants never see other tenancies or bank records. Do not expose keys, full account details unnecessarily, or PII in logs.
- Issued documents share a stable numbering service and immutable data snapshots. A4 and 80mm formats render the same receipt; reprint is not a new payment. Browser print fallback is mandatory; silent printing is optional and hardware-tested only.
- P0 structured PayBill references use only the approved `{account_prefix}#{building_code}{house_number}` format. House numbers remain text; building codes are explicit records. Preserve exact imported evidence and use case-folded comparison only. Reference changes, overrides and bulk migrations require a reason, effective date, independent review and immutable bill history. A matched reference is only a candidate; it never posts a payment by itself.
- Alerts are persisted, actionable and auditable. Use real provider delivery callbacks where available. Recheck arrears before dispatch, pause affected disputed amounts and prevent duplicate sends. Push is opt-in; in-app and SMS continue without it.
- PWA installability and offline draft queues are release features. No offline financial posting, approval or authoritative balance. Make sync state, stale data, retries and conflicts visible. Purge local private data on logout/revocation when reachable; avoid caching sensitive API responses and PDFs.
- All user flows need loading, empty, validation, permission-denied, error, retry, success and accessibility states. Responsive layouts, keyboard access, labels and non-color status cues. All meaningful actions write audit events and return navigable outcomes.
- No tenant-facing launch with fictional data, sandbox credentials or unresolved production blockers. Use feature flags for genuinely optional/incomplete features and disclose limitations to owner.

### 4. Delivery protocol
For every pull request, state requirement IDs, changed behavior, schema changes and rollback strategy, security implications, tested scenarios, remaining blockers and evidence. Update documentation and help content in the same change. For structured collection-reference changes, map and report `REF-01` to `REF-26` in `docs/ACCEPTANCE_TESTS.md` and the refactor acceptance tracker. Do not commit secrets, real bank statements or tenant records. Use anonymized fixtures only. Prefer integration tests against PostgreSQL for ledger/locking behavior and Playwright or equivalent for full user workflows. Never replace a production flow with a mock to make tests pass.

### 5. Order of work
A. Baseline audit and design system consolidation. B. Auth, property census and verified opening balances. C. Manual finance and receipt printing. D. Dual KCB channel integration (bank onboarding begins immediately). E. Field/caretaker and tenant portal. F. Alerts, operations, reporting, PWA and hardening (PWA foundation and notification outbox start early). G. Migration rehearsal, hardware and live bank testing, sign-off and two real closes. Each phase must leave a runnable product, not disconnected UI shells.

Read the full specification before implementing; follow acceptance tests and report actual completion status.

### Simplification baseline 06
Read `docs/simplification/BASELINE_06.md`. Owner-managed operator direct expense approval uses the existing self-approval policy; payment settlement still needs evidence. Continuous read models and import manifests remain rehearsal-only.

### Milestones 09–10
Read `docs/simplification/BASELINE_09_10.md`. The isolated Node rehearsal launcher connects the existing authentication and application dispatcher to the new financial routes. Never enable for production; follow the cutover and integrated test gates.

### Milestones 11–13
Read `docs/simplification/BASELINE_11_13.md` and `docs/simplification/LOCAL_ACCEPTANCE.md`. Current reports are not historical as-of statements. No mixed legacy/continuous totals or production activation. Run the complete integrated checks and retain evidence before changing the default.
