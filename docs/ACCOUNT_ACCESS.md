# HOUZEY ERP v0.9 account access and recovery

HOUZEY’s standalone app supports one phone sign-in for property staff, tenants and owners. The login account establishes identity. The property grant separately controls which buildings, tenancies, books, files and tasks that account can open.

## Run the application

Use Node 22.13 or later. Run the launcher in the extracted ZIP, or run `npm start`. The browser opens the phone sign-in page. This is the production account path and the default for local development. Use `npm run rehearse:login` for the same sign-in flow backed by a disposable practice database and randomly generated fixture passwords.

### Create the first workspace owner

Use the same working directory and `HOUZEY_LOCAL_DB` for the launcher and the setup command. Fill in the real workspace owner’s verified phone number and display name. The command prints a single-use setup link locally.

```sh
npm run setup:owner -- --phone 07XXXXXXXX --name "Workspace owner"
```

Open the link with the intended owner, set a password and sign in. The setup command is limited to the first owner. To replace a lost setup link before that owner has set a password, use `npm run setup:owner -- --replace-invitation`. That command only works on an unclaimed owner account.

For an existing database, the command preserves the original subject if it finds one owner. If it finds several historical owners, run `npm run setup:owner -- --list-existing` and choose the correct subject with `--subject`. Confirm the exact owner before enrollment. This edition has one credential workspace owner. Other legal owners can hold read-scoped owner portal grants.

### Set up the production owner

From the repository root, run the [owner setup script](../deploy/setup-production-owner.ps1) in a private PowerShell terminal. It uses your usual `.ssh\id_ed25519` key. Pass `-KeyPath` if your production SSH key has a different path.

```powershell
.\deploy\setup-production-owner.ps1
```

The script keeps the activation link on screen until you press Enter. If you lose the link or it expires before the owner activates, run `.\deploy\setup-production-owner.ps1 -ReplaceInvitation`. The replacement invalidates the previous link.

#### Set up directly on the VPS

Use the existing SSH key to open a private interactive session on `38.247.142.209`. When running through an SSH command, allocate a terminal with `ssh -t`. Run the setup script as the Houzey service user. The command uses the production database and HTTPS origin from the [deployment layout](PRODUCTION_DEPLOYMENT.md#server-layout).

```sh
sudo -u houzey env HOUZEY_LOCAL_PORT=4188 \
  HOUZEY_LOCAL_DB=/var/lib/houzey/pilot.sqlite \
  HOUZEY_PUBLIC_ORIGIN=https://houzey.mazaoyako.co.ke \
  /opt/houzey/runtime/node/bin/node \
  /opt/houzey/current/scripts/setup-owner.mjs --interactive
```

1. Enter the owner's display name and verified Kenyan mobile number at the prompts. Open the printed HTTPS activation link with the owner, or give it to the owner privately. The link expires after 24 hours and can be used once. Keep it out of shared terminals, tickets and release logs.
2. The owner opens the link, chooses a password of at least 15 characters and signs in with their mobile number. If the link has expired and the account has never activated, repeat the command with `--replace-invitation` in place of `--interactive`. A replacement invalidates the original link. After activation, use the reviewed password recovery process below.
3. Invite a separate trusted finance user for independent review of PayBill instructions and opening balances. Set their property role to **Finance** after creating the property. A technical administrator can handle owner password recovery if the owner appoints one.
4. Follow [Production onboarding](OPERATOR_GUIDE.md#production-onboarding) to enter the property and financial records, check the two receiving channels and invite tenants. Each tenant signs in with their own password and receives a grant only for the intended tenancy.

## Invite, assign and sign in

1. As the workspace owner, open **Login accounts → Invite an account**. Enter their verified number and name. Select **Link an existing identity** if they already have property grants, bills, or audit history under an earlier account ID. Check the person’s verified contact before linking.
2. Create the link and share it through your existing approved channel. The recipient opens it, sets their own password and signs in using the number already registered.
3. Go to **Property settings → Property access** for the intended property. On a phone, open **More** to find Property settings. Select the person’s login account, choose their role and confirm their exact tenancy or assigned caretaker units. Save and activate the draft. A signed-in person waiting for a grant sees **Property access pending**.
4. Retain independent book review permission where applicable. An agency book reviewer grant is separate from the person’s login and general property access.
5. If the activation link is lost or expires, find the invited person in **Login accounts** and replace their link. Replacing it invalidates the prior link.

Local inputs accept Kenyan numbers beginning with 07, 01, 254 or +254. They are stored and matched in international form. Each phone has one login identity. Give each user their own account and grant the same account access to multiple properties when appropriate. Tenant properties and repairs continue to be scoped by tenancy ID.

| Role or authority | What the user can do |
| --- | --- |
| Workspace owner | Manage property grants and login accounts, invite a technical administrator, and review eligible reset requests. |
| Technical administrator | Manage member login accounts and review authorised recovery requests in the same workspace, including the workspace owner’s. The owner handles recovery for technical administrators. |
| Property staff | Work within the property and book permissions granted to that individual. |
| Tenant | See their own balance, statements, receipts, enquiries and repairs. |
| Owner portal or delegated owner | Read the approved property or owner information provided by the grant. |
| Caretaker | See assigned units, repairs, meter work and approved spending flows. |

A technical administrator needs a separate property or book grant for routine operational access. The owner controls who receives that recovery authority. Register a verified technical administrator as part of deployment so the workspace owner has another person who can review their own recovery request.

## Password reset workflow

1. The person selects **Forgot password?** on the sign-in screen and enters their registered mobile number. The screen gives the same acknowledgment for available and unavailable accounts.
2. The owner or authorised technical administrator receives an actionable bell alert. Select it to open the matching reset request under **Login accounts**.
3. Contact the person through the verified contact already on file, confirm their identity, record how it was verified and confirm your own password. To approve, select **Approve and create reset link**. Use **Decline request** if you cannot establish identity.
4. Share the resulting single-use link privately. It expires in 30 minutes. If you need to invalidate an issued link, open the request and choose **Cancel reset link**. The person can request a fresh link when needed.
5. The account holder sets and confirms a new password. HOUZEY consumes the link, closes the outstanding recovery and revokes the existing sessions before the user signs in again.

The administrator approves a reset and shares a link. The account holder chooses the password. The system records requests, decisions, activation events, phone changes and credential changes. Contact evidence and decision notes should contain references and verification outcomes. Keep passwords, codes and full identity-document details out of those notes.

### Shared devices and staff handovers

- Select **This is a shared device** when signing in on a desk phone or tablet. This uses a nonpersistent browser cookie and a 45-minute server limit. Other member sessions are limited to eight hours. Owner and tech-admin sessions are limited to four hours.
- Use **My HOUZEY account → Sign out** before passing the device to another person. The app clears the session and local property drafts. Other open tabs recheck their session.
- **Active sessions** shows when each session started and when it expires. **Sign out everywhere** requires the current password and clears all sessions and outstanding reset links.
- **Manage account** lets the administrator suspend sign-in or change the verified number. Both revoke active sessions and outstanding links. Restoring access requires a new sign-in. Review property grants separately when a lease, employee or caretaker assignment ends.

## Engineering and deployment

| Layer | Responsibility |
| --- | --- |
| `drizzle/0006_account_access.sql` | Login accounts, sessions, reviews, audit, and rate counters |
| `server/auth/passwords.mjs` | Standard PBKDF2-HMAC-SHA256 verifier with 600,000 iterations and individual salts. Uses Node's async crypto implementation. |
| `server/auth/store.mjs` | Scoped directory and pending requests, initial provisioning and hashed token utilities |
| `server/auth/admin.mjs` | Reauthentication, same-workspace permissions, account lifecycle and recovery approval |
| `server/auth/http.mjs` | Same-origin JSON commands, sign-in budgets, session cookies, token redemption and session invalidation |
| `server/http.mjs` | Shared property and finance API. Uses the authenticated subject and retains the existing property gates. |
| `src/features/auth/` | Sign-in, activation, reset, login account admin and session views |
| `scripts/start.mjs` and `server/node.mjs` | Standalone application, loopback binding and optional fixed HTTPS reverse-proxy origin |
| `server/worker.mjs` | Existing private Site entry point. It keeps its platform identity boundary. |

Passwords use an allowlisted verifier format and have a 15-character minimum. Recovery and session tokens are random and the database stores only digests. Credentials, password verifiers, and tokens do not appear in directory or alert payloads. A successful password change, reset or suspension increments the account’s authentication version and invalidates prior cookies. Passwords are never included in workspace state or field drafts.

Active environment claims are derived from the session cookie on the standalone app. That app ignores caller-provided platform identity headers. Requests that change state require the same origin. Per-phone and per-address throttles limit credential guesses and reset traffic. Both data views and mutations check administrator authority, workspace scope and the current login. Recovery uses a single database transaction so simultaneous redemption attempts can consume a link once.

### Direct phone sign-in over HTTPS

Use the standalone Node application on the approved server. The existing private ChatGPT Site requires its own provider sign-in before it reaches HOUZEY. To present one phone sign-in to external tenant and staff users, publish the standalone app behind the property’s HTTPS reverse proxy.

Set the following in the service’s private environment and keep the app bound to its default loopback host.

```dotenv
HOUZEY_PUBLIC_ORIGIN=https://rent.example.com
HOUZEY_LOCAL_PORT=8788
HOUZEY_LOCAL_DB=/srv/houzey/data/workspace.sqlite
```

For Nginx, terminate TLS in the existing server configuration, preserve the canonical Host header and overwrite the client-address header. Serve the app at the root of its hostname.

```nginx
location / {
    proxy_pass http://127.0.0.1:8788;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
}
```

Use a dedicated service user, keep the SQLite directory available on a persistent local volume, and restrict permissions to that account. Run the initial owner setup against that same file. Check `/ready` behind the proxy and confirm the first login issues an HTTPS session cookie. A SQLite client rollout uses one persistent app instance or a deployment design that explicitly coordinates database writes and backups.

### Migrate an existing installation

1. Back up the current database and rehearse on an isolated copy. If the records are held in hosted D1, obtain a platform-approved export and rehearse the D1-to-SQLite transfer before any cutover. Match counts and approved finance digests.
2. Apply the forward migrations by starting or opening the copied database. Use the first owner setup command to bind the existing owner subject. Confirm the same properties, accounting books and statements are visible.
3. Re-invite users and link the eligible existing identities. Verify the account numbers with the property team and test a real staff, tenant, owner and tech-admin handoff in staging. Check that finance review and property grants still work with the original subjects.
4. Keep the previous application available during cutover. Treat an older release as an administrative rollback and keep the new schema and records. Rehearse recovery from an encrypted snapshot before migrating real tenant accounts. The local restore command invalidates recovered cookies and outstanding links. Review any password, phone or grant changes made after the backup before reopening access.

The manual production launch uses phone and password, reviewed recovery, and private handoff of activation links. External SMS and privileged MFA are deferred. See the [launch acceptance scope](ACCEPTANCE_TESTS.md#manual-first-production-launch-scope).

### API map

All routes below are under `/api/v1`. Authentication writes accept same-origin JSON.

| Endpoint | Function |
| --- | --- |
| `GET /auth/status` | Sign-in mode and first-owner setup state |
| `POST /auth/login` | Phone, password and optional shared-device setting. Issues a protected session cookie. |
| `GET /session` | Session identity, authority, and expiry |
| `POST /auth/request-reset` | Private intake by phone. Known active accounts get a deduplicated request. |
| `POST /auth/redeem` | Activation or reset token and password confirmation. Consumes the link without starting a session. |
| `GET /auth/admin` | Workspace-scoped accounts, eligible legacy links, reset requests and recent audit |
| `POST /auth/admin/invite` | Create an account or link an eligible existing subject and issue activation |
| `POST /auth/admin/resets/{id}` | Approve, decline or cancel a scoped recovery request after reauthentication |
| `POST /auth/admin/accounts/{subject}/activation` | Replace an invitation that has not been redeemed |
| `POST /auth/admin/accounts/{subject}/details` | Verified phone change, suspension or restoration |
| `GET /auth/sessions` | The viewing account’s own sessions and expiry times |
| `POST /auth/change-password` | Change a known current password and close existing sessions |
| `POST /auth/logout` and `POST /auth/logout-all` | Close the current session or all sessions. The latter requires reauthentication. |

The [validation guide](RELEASE_VALIDATION.md) records v0.8 finance evidence retained in the suite. See `tests/auth.test.mjs` for v0.9 behavior and `npm run verify` for the full run.
