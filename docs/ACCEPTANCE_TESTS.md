# Acceptance tests and production release gates

The matrix remains the requirements inventory. Cases are unexecuted unless the release evidence below says otherwise. Link automated test paths, source base, environment, run date and evidence to each ID. Use anonymized seed fixtures; run bank, printer and SMS tests with authorized live accounts/devices separately. P0 = release blocker; P1 = required before full operational sign-off, can be staged with explicit client acceptance and no misleading UI.

## Current production release evidence - 0.9.5-a267cf0

Production is active on source commit `a267cf0a8573f9d99693602a63616a249df103ec`; the verified artifact, snapshot, HTTPS checks, unchanged Nginx routing and rollback release are recorded in [production deployment](PRODUCTION_DEPLOYMENT.md) and the [release handoff](RELEASE_CANDIDATE.md). This release adds searchable switching among authorized tenant contexts and has no schema migration. Its source passed 74 unit/integration tests, 11 Edge scenarios, compiled smoke and a dependency audit with zero vulnerabilities. Slice 05 commit `f7b023935b783b5de70fdb812b71767ec2a2b1ca` passed 74 tests, 13 scenarios in Chromium, Edge, Firefox and WebKit, compiled smoke and dependency audit; see [hosted release verification](RELEASE_VALIDATION.md). This evidence is separate from the active live artifact. The acceptance tracker currently records 68 Pass, 33 Partial and 14 Not run.

## Release evidence — 0.9.4

- Local automated validation on 3 December 2026 passed `npm run verify`: 49 tests, the production build and compiled smoke check. `npm audit --audit-level=low` reported zero vulnerabilities. Source base: `ff65f99f2b19b22434db31434e8bf260b090a9fc`; runtime archive SHA-256: `8432a5a273aea6f3f54722c136595bf634b28ab7edbaf312f0cbde0415e91bf7`.
- `ALERT-05` was exercised in private staging with Edge and Windows Push Notification Services: an opted-in browser received a real team-message notification; its body was generic and did not expose message text. Turning push off unsubscribed the browser, and staging ended with zero subscriptions and queued push jobs. Production enrollment is per device and remains optional; the owner has not yet enabled it on a production device.
- The production snapshot restored to an isolated database and the candidate migration advanced it from schema version 7 to 8 while retaining 3 accounts, 1 active owner and 1 property. After deployment, production reported SQLite `quick_check=ok`, zero foreign-key issues, schema version 8 and the same account/property counts. This is migration and cutover evidence for `OPS-02`; it does not complete the broader `OPS-01` restore acceptance for balances, evidence files and login.
- `OPS-04` release health evidence: production service active, public `/ready` HTTP 200, push key loaded as a systemd credential, no startup warning that push was unavailable, and no change to the Houzey Nginx site configuration. All 26 preexisting containers and 15 Docker networks remained present. The full `OPS-04` recovery/retry scenario remains pending.
- All other acceptance cases remain open unless their own test evidence is recorded. Tenant, owner and operator participation, actual KCB onboarding, SMS, printers, and production-device push opt-in remain outstanding where applicable.

## Local candidate evidence — v0.9.5 Experience Slice 01

This is local branch evidence, not a production release sign-off. Source base: `87b56877c04c655aa9e0ea1cc0a77b2289148fb4` (`main`); branch: `refactor/v0.9.5-experience`. Baseline `npm run verify` passed 49 tests, the production build and compiled smoke check. After Slice 01, `npm run verify` passed 59 tests, the production build and compiled smoke check. `npm run test:e2e` passed five Microsoft Edge browser scenarios against the in-memory phone rehearsal. `npm audit --audit-level=low` reported zero vulnerabilities. Environment: Node.js 26.5.0, npm 11.17.0, Windows, Microsoft Edge.

The end-to-end tests cover overlay position/dismissal and browser history, preservation of unsaved password fields, single-property repair context and persisted urgent repair creation, arrears-bucket row filtering, and horizontal overflow at 320, 360, 390, 412, 768, 1024 and 1440 CSS pixels. Unit coverage includes due-date boundaries, date-only/leap-day behavior, settled/unknown balances and due-bucket count/amount reconciliation. Screenshots and detailed scope are in [the v0.9.5 implementation status](refactor-v0.9.5/IMPLEMENTATION_STATUS.md). This does not validate physical Android, Safari, assistive technology, production data, live push delivery, KCB, SMS or printer hardware; those acceptance cases remain open.

## Local candidate evidence — v0.9.5 Connect Slice 04

Slice 04 implementation passed `npm run verify` (64 tests, production build and compiled smoke), `npm run test:e2e` (9 Microsoft Edge scenarios), and `npm audit --audit-level=low` (zero vulnerabilities) on Windows with Node.js 26.5.0 and npm 11.17.0. The broadcast browser scenario uses fictional in-memory property and tenancy fixtures; no real tenant communication was sent. See [Connect implementation and evidence](refactor-v0.9.5/CONNECT.md).

The integration suite covers scoped recipient previews, explicit confirmation, private tenancy notices, access and book revalidation, duplicate/concurrent confirmation, cross-property rejection, report/read counts, generic push payload and per-device provider acceptance, and audited payment promises that do not change balances. The tracker records `CO-001`–`CO-020` individually. SMS and scheduled delivery remain disabled and are not represented as working. Individual recipient selection, external partial-failure retry, installed Android cold-start and physical device delivery remain open; the tests do not exercise live delivery or customer acceptance.

## Manual-first production launch scope

The owner approved production HTTPS, individually invited tenants and use of real property and finance records in manual mode. The owner enters the records after activation. Use the [deployment runbook](PRODUCTION_DEPLOYMENT.md) and [production onboarding guide](OPERATOR_GUIDE.md#production-onboarding).

| Deferred capability | Acceptance treatment for this launch |
|---|---|
| Privileged MFA | Defer the MFA portions of `AUTH-01` and `OPS-03`. Keep phone/password sign-in, individual invite and grant checks, session expiry and revocation, reviewed recovery and authorization in scope. |
| Automated and off-site backups | Defer the off-site recovery program. Record `OPS-01` evidence as pending for production until an encrypted restore verifies real balances, evidence files and access. Same-VPS snapshots can support a release rollback. |
| External SMS | Defer SMS delivery, provider callbacks and retries (`ALERT-02`, external portions of `ALERT-03/04/07`). Check in-app alerts and tenant notices in the current release. |
| KCB BUNI automation | Defer `PAY-02/03` and the callback/replay portions of `PAY-04/16` until KCB supplies the approved contract and test access. Verify both channels, statement import and duplicate protection in manual mode. Verify each channel separately before enabling automation. |

Keep these deferrals visible in release evidence. Record separately any scenarios exercised against the production deployment and any that still need owner, tenant, printer or provider participation.

| ID | Priority | Scenario and pass condition |
|---|---|---|
| AUTH-01 | P0 | Invite family user; login/MFA/recovery/revoke work; revoked session denied server-side. |
| AUTH-02 | P0 | Caretaker requests unassigned building by URL/API/export/file ID; all denied. |
| AUTH-03 | P0 | Tenant changes tenancy ID; cannot see other tenant or new occupant history. |
| AUTH-04 | P0 | Caretaker cannot approve own expense or post verified payment; privilege escalation blocked. |
| AUTH-05 | P0 | Change destination requires authorized approval/reauth and audit; previous bill snapshot unchanged. |
| PROP-01 | P0 | Register multiple properties/blocks/floors with same house labels; IDs distinct; no duplicate within building. |
| PROP-02 | P0 | Census draft and review; unresolved history flagged; no fabricated rent/balance. |
| PROP-03 | P0 | Import duplicate/invalid CSV rows; preview/errors; repeat import creates no duplicate records. |
| LEASE-01 | P0 | Move in, renew effective-dated terms, move out; no overlapping active lease and prior bills unchanged. |
| LEASE-02 | P0 | Deposit refund with approval/external evidence; liability decreases once; no income misclassification. |
| BILL-01 | P0 | Run same billing month twice and concurrent run; one charge per configured rule. |
| BILL-02 | P0 | Rent rate changes mid-period; approved policy applied; issued historical bill preserved. |
| BILL-03 | P1 | Meter readings validate anomalies; approved utility preview posts once; flat rate works. |
| FIN-01 | P0 | Opening balance KES 5,000 arrears, 2,000 credit and 10,000 deposit correctly reflected; source evidence/reviewer retained. |
| FIN-02 | P0 | Post verified amount; journal balances, allocations within charge and available payment, receipt and outbox atomic. |
| FIN-03 | P0 | Concurrent allocations attempt to overuse payment; one rejected or safely bounded; no duplicate ledger. |
| FIN-04 | P0 | Crash between posting and notification; durable outbox retries without extra posting/receipt. |
| PAY-01 | P0 | Configure two channels independently; correct tenant payment instructions, account attribution and health. |
| PAY-02 | P0 for live API | Authentic KCB event for each channel processes per approved contract; test actual provider IDs and evidence. |
| PAY-03 | P0 for live API | Invalid/unauthorized callback and unknown account rejected/quarantined; no payment. |
| PAY-04 | P0 | Same callback repeated and statement imported twice; exactly one canonical transaction/payment/receipt. |
| PAY-05 | P0 | Two tenants owe same amount; name/phone/amount only cannot auto-allocate. |
| PAY-06 | P0 | KES 15,000 due; KES 10,000 paid to wrong family PayBill B; approved allocation leaves 5,000 due and original B recorded. |
| PAY-07 | P0 | Cross-legal-owner payment flags settlement; no false cash movement or automatic approval. |
| PAY-08 | P0 | Wrong external recipient/screenshot only; claim pending/disputed, no ledger credit/receipt. |
| PAY-09 | P0 | Spouse pays, verified code linked by reviewer; correct lease credited. Old reference never credits new occupant. |
| PAY-10 | P0 | KES 20,000 rent + 1,400 utility, receipts 18,000 + 6,000; credit 2,600; separate deposit 20,000 remains liability. |
| PAY-11 | P0 | Split payment across eligible charges/units; exact totals, scope enforced. |
| PAY-12 | P0 | Full/partial reversal restores correct outstanding balance and linked receipt correction, idempotent. |
| PAY-13 | P0 | Cash acknowledgement and banking batch; bank deposit not second rent payment. |
| PAY-14 | P0 | Personal deposit and inter-account transfer classified without rent income; fees accounted separately. |
| PAY-15 | P0 | Statement preview invalid rows, duplicates, checksum/source rows; incomplete identity held for review. |
| PAY-16 | P0 | Simulate provider outage; stale banner, fallback import/manual workflow; recover and replay safely. |
| PAY-17 | P0 | Two channels settling same account; unified receiving account reconciled without double-counting. |
| ARR-01 | P0 | Partial payment updates current/historical charges, overdue bands reconcile exactly to underlying items. |
| ARR-02 | P1 | Promise partial/full/broken outcomes track verified payment and generate correct follow-up. |
| ARR-03 | P0 | Open dispute pauses affected reminders only; no automatic waiver or eviction. |
| TEN-01 | P0 | Tenant invite/login, own balance, correct channel instructions, bill and receipt download on mobile. |
| TEN-02 | P0 | Report erroneous payment, finance reviews, tenant sees case outcome and receipt only after verified allocation. |
| TEN-03 | P1 | Tenant submits repair with photo, receives updates, can confirm resolution/reopen. |
| TEN-04 | P0 | Expired/reused verification link denied; phone change and former tenant access handled safely. |
| CARE-01 | P1 | Daily/weekly schedule generates one checklist run per window, captures notes/evidence, manager reviews. |
| CARE-02 | P1 | Failed critical item creates one maintenance case and escalation; repeated submission does not duplicate. |
| CARE-03 | P1 | Caretaker submits expense request, manager returns/rejects/approves, actual expense independently verified and posted once. |
| CARE-04 | P1 | Approval not cash expense; over-budget amount requires revised approval; payment evidence links settlement. |
| CARE-05 | P1 | Inspection/meter records capture old/current values, anomalies and photo; unauthorized bill posting denied. |
| CARE-06 | P1 | Visit history and promises shared with authorized family; internal comments not tenant-visible. |
| DOC-01 | P0 | Same receipt snapshot/number/amount in A4 and true-width 80mm; payment date and issued date consistent. |
| DOC-02 | P0 | Real 80mm print at correct width, long name and multiple allocation rows wrap; no cutoff; QR scans if enabled. |
| DOC-03 | P0 | A4 multi-page document repeats headers, no clipping; downloadable and readable. |
| DOC-04 | P0 | Reprint preserves number, records print attempt and COPY label; no ledger change. |
| DOC-05 | P0 | Printer unavailable: download/browser fallback; app never claims actual print without feedback. |
| DOC-06 | P0 | Corrected receipt linked, original retained; unauthorized document URL denied. |
| ALERT-01 | P0 | Real in-app alert persisted, unread count correct, action opens scoped entity, survives restart. |
| ALERT-02 | P0 | Real SMS test submission, provider ID and accurate delivered/failed/unknown state; no fake delivery. |
| ALERT-03 | P0 | Rent reminder queued then paid; final balance check cancels; partial payment changes amount. |
| ALERT-04 | P0 | Duplicate domain event/job restart does not duplicate intended notification. |
| ALERT-05 | P1 | Push subscription opt-in, test actual delivery on supported device, revoke/unsubscribe; fallback works if denied. |
| ALERT-06 | P1 | Checklist/expense/maintenance alerts reach assigned user only, deep link and escalation correct. |
| ALERT-07 | P0 | Provider failure visible; retry and alternate channel do not falsely claim delivery. |
| PWA-01 | P0 | Valid HTTPS manifest, icons, service worker, install on supported Android/desktop; tenant normal browser works. |
| PWA-02 | P0 | Offline draft checklist/visit/expense/claim, reload retains draft, reconnect syncs once. |
| PWA-03 | P0 | Offline attempt to post verified payment/approval blocked; stale state prominent. |
| PWA-04 | P0 | Conflict with changed server revision presented; no silent overwrite; revoked user cannot sync. |
| PWA-05 | P0 | Logout/account switch clears relevant private drafts/cache per policy; no sensitive API/PDF service-worker cache. |
| PWA-06 | P1 | Service-worker update preserves supported pending drafts, foreground sync works without background sync. |
| REP-01 | P0 | Dashboard figures tie to ledger; current rent vs cash received vs deposit/unallocated distinct. |
| REP-02 | P0 | Property/period/legal owner filters apply consistently in drilldowns, CSV and PDF. |
| REP-03 | P0 | Reconcile both channels and receiving accounts to statement; no unexplained difference; explained exceptions listed. |
| REP-04 | P0 | Close, lock period, rollover retains debts; authorized reopen/version history and adjustments audited. |
| OPS-01 | P0 | Restore encrypted backup to isolated environment; financial totals, files and login verified against expected snapshot. |
| OPS-02 | P0 | Migration rehearsal and cutover window payments handled exactly once; one receipt issuer. |
| OPS-03 | P0 | Security checks, upload validation, MFA, scoped files/exports, secret scan and monitoring pass. |
| OPS-04 | P0 | Production deployment health, worker and job retries survive restart; no demo credentials/data. |
| OPS-05 | P1 | Two monthly closes run independently by family; support time, collection and verification baselines measured. |
| UX-01 | P0 | Every P0 screen has actual backend, loading/empty/error/forbidden/success states, mobile and keyboard usability. |
| HELP-01 | P1 | Role-specific onboarding and help explain actual workflow including wrong payment, printer, offline and caretaker approval. |

## Tenant notice inbox acceptance (TEN-NOTICE-01 to TEN-NOTICE-10)

These cases cover the local tenant interface refactor. Production walkthrough records do not count as tenant acceptance or real finance evidence. Test status and evidence are tracked in [the v0.9.5 acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv).

| ID | Priority | Scenario and pass condition |
|---|---|---|
| TEN-NOTICE-01 | P0 | A tenant-only account sees tenant navigation without staff workspace links; the tenant tab bar remains reachable on mobile. |
| TEN-NOTICE-02 | P0 | The property/context selector lists only current authorised memberships and switching context reloads tenancy-scoped data. |
| TEN-NOTICE-03 | P0 | Opening, reading and mark-all-read update server-side state for the current account and tenancy only; counts survive reload. |
| TEN-NOTICE-04 | P0 | Notice delivery time comes from a successful delivery timestamp or attempt; draft creation time is never presented as delivery. |
| TEN-NOTICE-05 | P0 | Separate notices with identical content retain separate identity, read state and navigation targets. |
| TEN-NOTICE-06 | P1 | Notice search, unread/read and category filters compose; empty states are clear and resettable. |
| TEN-NOTICE-07 | P0 | Desktop inbox uses a split reader; narrow layouts open a single reader with a working back action, restored focus and no page-level horizontal overflow. |
| TEN-NOTICE-08 | P0 | An inaccessible or invalid notice target shows an unavailable state and does not disclose another tenancy's content. |
| TEN-NOTICE-09 | P1 | Interface language preference remains account-scoped across authorised property contexts; changing it does not rewrite the authored notice. |
| TEN-NOTICE-10 | P0 | A tenant payment enquiry, repair request or eligible bill dispute persists with its server ID/status and returns to the matching scoped Help record. |

## P0 tenant interface correction (TEN-UX-01 to TEN-UX-18)

These IDs match the supplied P0 correction and are separate from the earlier TEN-NOTICE workflow checks above. Status and evidence are recorded in the [acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv).

| ID | Priority | Scenario and pass condition |
|---|---|---|
| TEN-UX-01 | P0 | The primary tenant notice list contains no Reveal-based notice records. |
| TEN-UX-02 | P0 | Each notice card shows its subject, preview and a meaningful server-evidenced delivery timestamp. |
| TEN-UX-03 | P0 | Selecting a notice opens its dedicated reader. |
| TEN-UX-04 | P0 | The split reader is usable at 1024px and 1440px. |
| TEN-UX-05 | P0 | Mobile notice reading works without horizontal overflow at 320px, 360px, 390px and 412px. |
| TEN-UX-06 | P0 | Opening an unread notice persists the appropriate server-side read state. |
| TEN-UX-07 | P0 | Notice unread counts remain correct after a full page reload. |
| TEN-UX-08 | P0 | Notice-specific Mark all as read does not change unrelated notifications. |
| TEN-UX-09 | P0 | Push and global notification links open the correct authorised notice. |
| TEN-UX-10 | P0 | Existing intentional test notices remain intact and separate, including identical content. |
| TEN-UX-11 | P0 | Property context and the page heading do not repeat the property name unnecessarily. |
| TEN-UX-12 | P0 | Interface language selection is available in AccountMenu and absent from the portal header. |
| TEN-UX-13 | P0 | English/Kiswahili preference updates immediately and persists after reload. |
| TEN-UX-14 | P0 | Tenant-only desktop users do not receive a redundant single-item workspace sidebar. |
| TEN-UX-15 | P0 | Multi-property and multi-membership accounts retain authorised context switching; search filters authorised property, unit and role choices, preserves the active context and reports no-match clearly. |
| TEN-UX-16 | P0 | Notice search and filters operate on authorised records and expose clear empty states. |
| TEN-UX-17 | P0 | Unauthorised notice identifiers cannot disclose another tenancy's content. |
| TEN-UX-18 | P0 | Existing tenant finance, support and operational workflows remain functional. |

## P0 structured collection reference acceptance (REF-01 to REF-26)

These cases extend `PAY-01`, `PAY-05`, `PAY-09`, `TEN-01`, `REP-03` and `ALERT-03`. The structured-reference code is included in active release `0.9.5-a267cf0`; local scenario status and evidence remain in `docs/COLLECTION_REFERENCE_SYSTEM.md`. No live destination is configured, and the fabricated Jacaranda records do not count as real statement or tenant acceptance evidence.

At initial P0 slice integration, local verification passed 73 unit/integration tests, the production client/Worker build and compiled smoke checks; the 10 Edge scenarios used an in-memory rehearsal. REF-01 to REF-25 had local pass evidence and REF-26 was then partial. On 6 December, the dedicated browser scenario in commit `f7b0239` rendered the approved property, building, house, PayBill and collection reference into a selected recipient preview; related server tests recheck access at confirmation. REF-26 is now Pass in the [acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv). The preview remained unsent. Structured references are deployed, but Jacaranda Court aliases remain pending and no actual KCB destination or tenant mapping is configured. The tenant inbox/mobile-navigation refactor is included in active release `0.9.5-a267cf0`; its separate scenario results are tracked below, and Jacaranda Court has no tenant grants. See the [P0 implementation record](COLLECTION_REFERENCE_SYSTEM.md) and the [captured local screens](refactor-v0.9.5/evidence/structured-reference-settings.png), [tenant copy view](refactor-v0.9.5/evidence/tenant-payment-copy-mobile.png).

| ID | Priority | Scenario and pass condition |
|---|---|---|
| REF-01 | P0 | Validate the configured template; require each approved token once and reject malformed or unsupported tokens and separators. |
| REF-02 | P0 | Generate `{account_prefix}#{building_code}{house_number}` on the server from configured values. |
| REF-03 | P0 | Preserve the single `#` separator in generated references and reject unsupported banking syntax. |
| REF-04 | P0 | Preserve registered house numbers as text, including leading zeroes and approved punctuation. |
| REF-05 | P0 | Retain exact case and raw statement/rent-roll evidence; canonical comparison does not rewrite evidence. |
| REF-06 | P0 | Canonical matching folds case only; separators remain significant. |
| REF-07 | P0 | Keep transaction IDs, filenames, URLs and general identifiers on their existing strict validators. |
| REF-08 | P0 | Reject empty, trimmed, control-character, out-of-alphabet and overlength collection references. |
| REF-09 | P0 | Use only explicitly configured block-to-building codes; never derive a code from a display label. |
| REF-10 | P0 | Missing house number or building code prevents generation and leaves payment instructions unavailable. |
| REF-11 | P0 | Existing lease and fixed account-reference channels continue to work. |
| REF-12 | P0 | Two approved channels can have independent PayBill, account, tenancy and effective-date settings. |
| REF-13 | P0 | Duplicate detection is scoped to the receiving account plus PayBill and overlapping effective interval. |
| REF-14 | P0 | An explicit shared receiving-account key detects duplicate references across properties; rejected approval persists no change. |
| REF-15 | P0 | Pending channel configuration is invisible to tenant instructions until independent approval. |
| REF-16 | P0 | New tenancy onboarding stores the server-generated structured reference and an effective-dated approved mapping. |
| REF-17 | P0 | A manually entered reference override remains pending until a different authorised reviewer approves it. |
| REF-18 | P0 | Future channel changes preserve current instructions until their effective date; retiring an assigned channel does not silently route to a different PayBill. |
| REF-19 | P0 | Tenant projection contains only that tenancy's active instructions and excludes receiving-account IDs, cross-channel settings and other tenancy mappings. |
| REF-20 | P0 | Mobile tenant payment instructions show the exact PayBill and reference, separate copy actions and English/Kiswahili guidance. |
| REF-21 | P0 | Bulk migration preview identifies current, ready, vacant, missing and conflicting rows; only selected ready rows can be proposed. |
| REF-22 | P0 | Migration preview is bound to current property data; stale or changed selection is rejected and refreshed before review. |
| REF-23 | P0 | Migration does not change tenant instructions until the maker/checker review completes; reviewer revalidates the preview. |
| REF-24 | P0 | Issued bill and receipt snapshots retain their original destination after later code or reference changes. |
| REF-25 | P0 | Rent-roll and statement import preserve exact `#` references; unmatched or ambiguous statement movements remain review items and do not post by reference alone. |
| REF-26 | P0 | Connect templates allowlist property, building, house, PayBill and current reference values; financial dispatch refreshes access, balance, disputes and destination. |

## Release gate sequence

1. Repository baseline and requirements mapped; no destructive rewrite without review.
2. Manual-first launch: validate the in-scope finance, identity, registry, documents, in-app alerts and PWA workflow. Confirm the two channels are independently configurable. The owner reviews actual receiving statements and approved openings when preparing the first property and month. Record deferred acceptance against the manual-first launch scope above.
3. Live automation gate: PAY-02/03 and representative real dual-channel matches, duplicate/reversal/outage checks passed with bank-approved access. Enable per-channel flags individually.
4. Complete v1 operational gate: P1 caretaker, utility, tenant maintenance, push where supported, help and reporting accepted; verify real printers, actual devices and SMS delivery evidence. Optional features may be explicitly excluded only with recorded scope approval.
5. Customer success gate: opening balances signed, training completed, independent two-month close, agreed support/handover and privacy requirements. Capture anonymized baseline and outcomes only with permission.

For every failure record severity, reproduction, owner, mitigation, retest result and release decision. No mock success, skipped test represented as pass, or unsupported provider feature represented as live.
