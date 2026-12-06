# HOUZEY ERP v0.9.5

HOUZEY is a property operations and finance workspace for Kenyan residential agencies and owner-operators. Staff run tenancies, repairs, communications and monthly books. Tenants, owners, delegated owners and caretakers sign in to property-scoped portals. The same API serves local SQLite and the hosted D1 database.

[Production deployment](docs/PRODUCTION_DEPLOYMENT.md) · [Current release handoff](docs/RELEASE_CANDIDATE.md) · [Interface and navigation](docs/UI_UX_REFACTOR.md) · [Phone accounts and recovery](docs/ACCOUNT_ACCESS.md) · [Usability review](docs/USABILITY_REVIEW.md) · [Finance and operations handoff](docs/FINANCE_RELEASE.md) · [Operator guide](docs/OPERATOR_GUIDE.md)

## Start the packaged build

Use Node.js 22.13 or newer and extract the whole ZIP into a writable directory.

| System | Startup |
| --- | --- |
| Windows | Open `START_HOUZEY.cmd`. |
| macOS and Linux | Run `sh START_HOUZEY.sh` from the extracted directory. |
| Any system with Node | Run `node scripts/start.mjs` from the extracted directory. |

Open the address printed in the terminal, usually `http://127.0.0.1:8788/`. The ZIP includes the compiled app. The launchers build from source when the compiled output is absent. The standalone server uses phone sign-in and saves data in `.houzey-local/pilot.sqlite`.

### Set up the first owner

From the same extracted directory, run `npm run setup:owner -- --phone 07XXXXXXXX --name "Workspace owner"` using the verified owner number. Open the one-time link printed in the terminal to set the password and sign in. Use the same database path and environment as the server. The command keeps the existing property-owner identity when there is only one. See the [migration and recovery guide](docs/ACCOUNT_ACCESS.md) for existing installations and how to invite the technical administrator.

## Practice with nine roles

Run `npm run rehearse:login` from the packaged or built directory. The terminal prints a single local address and generated fixture credentials for the owner, technical administrator, staff, tenant and owner portals. Use separate browser profiles to watch a reset request reach the administrator’s bell. Acacia Court demonstrates agency approvals and field work. Jacaranda Court demonstrates opening balances, two receiving accounts and the tenant statement. Closing the rehearsal clears its fictional records. `npm run rehearse` still provides nine separate local role URLs for quick finance walkthroughs.

## Build from source

```sh
npm ci
npm run dev
npm run verify
npm start
```

`npm run verify` runs the application tests, builds the Vite client and Worker, and checks the compiled release against a disposable database. `npx playwright test --project=edge` runs the isolated browser workflows. CI is configured to run Chromium, Edge, Firefox and WebKit projects independently; browser binaries can be installed with `npx playwright install chromium firefox webkit msedge`. `npm run dev` uses the same API with a local SQLite file. See [.env.example](.env.example) for local overrides.

Run `npm run test:e2e` to build and exercise the account overlay, mobile account sheet, report due-bucket drill-down, scoped repair form and responsive shell in Microsoft Edge. The suite creates fictional records in an in-memory SQLite rehearsal and does not use the normal local workspace database.

The v0.9.5 Slice 01 implementation, acceptance evidence, screenshots and remaining roadmap are documented in [the refactor status](docs/refactor-v0.9.5/IMPLEMENTATION_STATUS.md). The original proposal and full roadmap are retained in [the reference pack](docs/refactor-v0.9.5/reference-pack/README.md).

## Work in HOUZEY

| Area | Workflow |
| --- | --- |
| Today and Work queue | See portfolio figures, recent activity and assigned book, procedure, repair, expense, payment and move-out work. Filter by property, month and work type. |
| Properties and Tenants | Add units and effective-dated lease terms. Preview rent-roll CSV changes and row errors, confirm imports and retrieve the filed originals. Handle renewal and move-out review. |
| Property check | Save what you find on site, flag missing details and send the check for review. Confirmed units appear in the unit register. |
| Monthly finance | Migrate verified opening balances, stage bills and metered charges, approve adjustments, reconcile the actual receiving accounts, post verified receipts during the month and approve the close. |
| Owner accounting | Review caretaker estimates and actual invoices. Verified invoices join the property expenses for bank evidence matching. Review approved statements, protected cash and externally confirmed owner remittances. Carry approved openings to the next month. |
| Checklists and meter readings | Schedule checks for assigned caretakers, review responses and escalate failures into linked repairs. Record water or electricity usage with evidence and an independent review. |
| Repairs and Messages | Assign repairs, capture field notes and photos, attach supplier evidence, use team threads, and deliver or retry notices in the tenant portal. |
| Portals | Tenant balance, bills, receipt and statement history, disputes and repairs. Owner and delegated-owner statements and activity. Caretaker units, field jobs, drafts and team messages. |
| Documents and Reports | Find bills, receipts and statements. Print A4, 80 mm and PDF through the browser. Export scoped collections, arrears, reconciliation, occupancy and owner reports. |
| Settings and access | Invite individual phone accounts, review recovery, and assign property roles to registered people. Approve PayBill channels and tenancy assignments. Follow contextual guides and publish reviewed procedures. |

[Operator guide](docs/OPERATOR_GUIDE.md) · [Workflow coverage](docs/WORKFLOW_COVERAGE.md) · [Acacia fixtures](docs/fixtures/README.md)

The [owner-operator build notes](docs/OWNER_OPERATOR_BUILD.md) track the v1 implementation and verification against the current source.

The P0 structured collection-reference implementation adds server-generated `{account_prefix}#{building_code}{house_number}` references, effective-dated review, migration preview and mobile tenant copy instructions. It is included in active production release `0.9.5-a267cf0`, along with searchable switching among authorized tenant contexts. Its scenario evidence is in [the P0 implementation record](docs/COLLECTION_REFERENCE_SYSTEM.md) and [REF-01 to REF-26](docs/ACCEPTANCE_TESTS.md#p0-structured-collection-reference-acceptance-ref-01-to-ref-26); a real PayBill destination and tenant mapping remain unconfigured.

## Engineering and deployment

The source, migration journal, compiled Worker and standalone server are included. The private Site’s Worker retains the hosting platform’s identity. For direct phone sign-in, use the standalone Node server behind your HTTPS reverse proxy. Follow the [phone account runbook](docs/ACCOUNT_ACCESS.md) and the [engineering guide](docs/IMPLEMENTATION.md) for setup, scope, backups and recovery.

The production launch supports manual bank reconciliation and in-app notices. The owner's **Settings → Integrations** shows the status of SMS and each approved PayBill channel. Live KCB feeds and external SMS require approved provider access and verification. See the [production onboarding guide](docs/OPERATOR_GUIDE.md#production-onboarding).
