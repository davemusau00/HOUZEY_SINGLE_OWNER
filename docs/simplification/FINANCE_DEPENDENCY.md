# S03 | Financial dependency audit (initial findings, decision open)

Baseline: 819b88bc71161b2a3dcfc85f521053cc8eb092a1. Source review only, not a two-month proof.

| Source | Verified dependency | Impact |
|---|---|---|
| `server/books/commands.mjs` | opening/account configuration stage and independent review; rent-roll staging then issue-bills in rent_review; verified payment publishing requires issued/open reconciliation | Simply hiding book controls would block normal rent work |
| `server/books/rollover.mjs::nextPeriod` | requires approved `book.close`; copies prior proof bank balances, unpaid obligations, holds, payout carry, reversal history, prior statement digest and account statement closings | Cannot manufacture a predecessor close to materialise January rent |
| `server/books/repository.mjs` | `start-next-month` creates successor, event idempotency; prior book linkage calls nextPeriod when reconstructing reversible evidence | Closing dependency also affects later corrections, not just navigation |
| `server/books/accounting.mjs::project` | uses issued journal, opening, evidence rows, allocations, transfers, reversals, approved adjustments, account tie; `publishedProof` uses approved close or verified-only projection | Reuse proof for reads; preserve evidence-backed posting and immutable snapshots |
| `server/operations/portfolio.mjs` | selected book period, issued proof, outstanding bills, current-period rent allocation and live occupancy | Existing rent coverage counts accessible books rather than all properties; slice adds conservative missing-property coverage |

## Proposed ADR path

1. Map exact book creation/issuance/receiving/reversal/adjustment dependencies and invariant tests. Identify which fields are necessary for rent obligations vs bank reconciliation. Test two periods with prior unpaid obligations, deposit and credit, ambiguous payment, a late receipt and correction. Keep financial data in one authority.
2. Test adapter option A only if a next-period obligation and verified receipt can be created without treating unreconciled predecessor cash as verified. No relaxing review, fake bank statement, or invented close.
3. If not viable, choose option B continuous rental subledger with approved additive migration, single authority per property/cutover, original charge due dates and receipt IDs, protected credit/deposits, idempotent occurrence keys, source evidence and immutable legacy snapshots. Separate operational charges and bank reconciliation from formal reporting close. Record an explicit approval decision before implementation.
4. Establish parity fixture: December KSh 10,000 due, KSh 4,000 verified; December unreconciled; January KSh 10,000 due independently; late verified January payment of KSh 8,000 allocated under approved policy, original December obligation still traceable, no fictitious cash movement. Add deposits, credits, reversal and duplicate/restart cases. Verify final values against actual financial policy rather than hardcoding desired output.
5. Migration dry run and isolated restore. No dual writers or production schema changes without approval. Record reconciliation deltas, unresolved exceptions and rollback/forward fix. Release gate: normal rent operation never requires manual open/close. Until proven, pilot explicitly retains existing finance setup.

Current decision: pending. Read-only owner slice can proceed independently, but finance migration is not authorised by merely approving the visual product direction.
