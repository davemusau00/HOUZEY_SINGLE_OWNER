# Completion pass | cumulative integration candidate

Baseline: refactor/v0.9.5-experience at 819b88bc71161b2a3dcfc85f521053cc8eb092a1, checked 6 December 2026. Direct clone failed again (DNS). This pack replaces the 01–04 pack when starting from that exact baseline; do not blindly reapply to a modified tree.

## Implemented source changes

- `SimpleInsights.jsx` and `simple-insights.mjs`: actionable charge-status distribution and original due-date outstanding bars; no guessed figures or unknown-as-zero. Counts are charges rather than houses. Paid and part-paid filters select the corresponding records. No payment is separate from all outstanding.
- `QuickForm.jsx`: direct labelled actions for payment evidence, repair requests and expense creation; existing forms, commands and permissions retained. In simple mode the primary form is not a native disclosure. Hide preserves inputs; busy locks hide. Existing secondary disclosures remain. Caretaker repair form also uses this interaction.
- Existing broadcast composer now has searchable touch-friendly checkboxes, 40-recipient cap and clear selection, with existing server preview and explicit dispatch intact. Selected recipients are property-scoped by server validation. The rent shortcut still opens the composer, not an automatic send or a preselected audience spanning properties.
- Tenant quick-action targets now map to Help, not Notices. Caretaker repair/spending targets map to the matching page, with action shortcuts added. Existing notice reader and payment instructions retained.
- `continuous-rent-plan.mjs` (shared + server adapter): candidate planning based on actual billing calculator and approved date-effective destination. Stable logical occurrence key, EAT dates, effective start and original due-date preservation, no premature issuance, blocked invalid plans. The adapter is not wired into a live scheduler or posting endpoint.
- `occurrence-replay.mjs`: immutable occurrence comparison; retries on another date do not require another charge; changed amount/reference is a correction conflict, not overwrite. Incomplete/conflicting plans produce no new charges.
- `cutover-audit.mjs`: exact identity-level parity for outstanding rent/utility and protected deposit/credit, plus original dates and reference. A matching aggregate alone is insufficient.
- `scripts/inspect-simple-cutover.mjs`: read-only inventory of actual book snapshots on an isolated SQLite restore, preserving source digests, financial totals, receipt evidence and unresolved review items. Writes a new restricted JSON output file only. It does not migrate or authorise a cutover. This inventory adapter needs real repository verification; no actual restored customer DB was available.

## What remains essential

The isolated continuous ledger remains a proof. The production writer, durable scheduler/outbox, financial evidence adapter and per-property authority switch have not been implemented or enabled. The actual legacy/new reconciliation migration, payment verification independent of books, partial reversals/refunds/splits, bank reconciliation and cross-period historical reports require implementation and approval against real source/data. The adapter/ledger architecture requires product and financial approval. Do not claim mandatory book operations have been removed. Direct owner expense recording still follows existing review and bank evidence rules; do not silently classify approved invoices as paid. Physical devices, customer tasks, complete build/browser tests, integration preflight, provider verification and restore rehearsal remain unexecuted. Contextual help should be updated and tested after routes are integrated; prior help remains intact.

## Next integration steps

1. Inspect clean current branch and latest HEAD. Run baseline `npm run verify` and `npm run test:e2e` on rehearsal data. Use guarded preflight or manually reconcile if newer work exists.
2. Run all added tests, then full existing suite and browser tests. Specifically test tenant payment/repair action routing, caretaker spending/repair shortcuts, hidden form input preservation, membership changes, broadcast 40-recipient cap, chart-to-filter exact matching and payment/expense review. Verify the actual renderer at 320/390/1440px.
3. Restore a verified encrypted backup to an isolated `.rehearsal.sqlite` copy. Run `node scripts/inspect-simple-cutover.mjs <copy> <new-private-output.json>`; output contains private payment metadata, do not commit/share it. Reconcile against the original archive and real receiving evidence. A self-audit is not independent target parity.
4. Complete the approved production authority and transactional migration, durable issuance, evidence-backed posting, reversals and reporting, then two-month integrated acceptance before simple mode becomes default. Never connect fixtureVerified or the proof ledger to a live endpoint.
5. Preserve all existing records and permissions; no production data changes or deployment until explicitly approved.

Test evidence: standalone tests in TEST_RESULTS.txt. Syntax parse only for added source files, not compiled full app. Current repository preflight and UI rendering not executed. All implementation status entries remain candidates until actual integration verification.
