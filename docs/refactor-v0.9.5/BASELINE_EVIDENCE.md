# v0.9.5 refactor baseline evidence

**Run:** 4 December 2026 (Africa/Nairobi)
**Worktree:** `D:\HOUZEY_SINGLE_OWNER\HOUZEY_SINGLE_OWNER-v0.9.5-experience`
**Branch / source:** `refactor/v0.9.5-experience`, HEAD `640bf638727eaff46205c57fbdb882405701d316`
**Implementation under test:** `4e508d754c28810f0f731b28726ef1cd23e8e7ca` (the HEAD change after it is documentation only)
**Remote state:** local candidate matched `origin/refactor/v0.9.5-experience`; `origin/main` remained `87b56877c04c655aa9e0ea1cc0a77b2289148fb4` after fetch.

## Environment and commands

Windows PowerShell, Node.js `v26.5.0`, npm `11.17.0`, Microsoft Edge. The application uses SQLite migrations `0000_pilot_books.sql` through `0007_message_push.sql`; no migration was added by Slice 01. Browser setup uses the repository's isolated phone rehearsal with fictional data.

| Command | Result |
| --- | --- |
| `npm ci` | Passed; 40 packages installed, 41 audited, zero vulnerabilities. npm reported the repository's existing `esbuild@0.28.2` install script is not yet in npm's `allowScripts` list. The build below succeeded. |
| `npm run verify` | Passed: 59/59 Node tests, Vite production build, compiled application smoke checks. |
| `npm run test:e2e` | Passed: 5/5 Microsoft Edge scenarios; responsive widths 320, 360, 390, 412, 768, 1024 and 1440 CSS px. |
| `npm audit --audit-level=low` | Passed: zero vulnerabilities. |

No linter, type-checker, migration test command or production-device/browser job is configured in `package.json`. This records only checks actually run. Physical Android/iOS, Safari, assistive technology, live tenant participation, live KCB/SMS, and printer hardware remain unverified.

## Worktree boundary

The refactor worktree was clean before dependency installation and baseline checks. The original `main` worktree at `D:\HOUZEY_SINGLE_OWNER\HOUZEY_SINGLE_OWNER` remains unchanged at `87b56877c04c655aa9e0ea1cc0a77b2289148fb4`, with the user's untracked `devplan.md.md` and supplied Slice 01 package left in place. No production host, live database or credentials were accessed.

## Hash reconciliation

The old Slice 01 status and acceptance rows recorded `4e508d723cf3cbb8c1fb978f4e8627887e82d0cf`, which is not a commit in this repository. `git rev-parse 4e508d7` resolves to `4e508d754c28810f0f731b28726ef1cd23e8e7ca`. The historical test run was against the implementation tree at that exact commit; the follow-up `640bf638727eaff46205c57fbdb882405701d316` changes only documentation. All historical evidence references now use the resolved hash. This baseline rerun establishes the current software tree independently.

## Baseline acceptance snapshot

At the recorded Slice 01 baseline, the 61-row reference tracker contained 4 Pass, 13 Partial and 44 Not run rows. Its history is retained; subsequent rows must cite the exact source commit, environment, command/review and evidence. Missing coverage remains open rather than being inferred from a green build.
