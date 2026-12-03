# HOUZEY production deployment

The production origin is `https://houzey.mazaoyako.co.ke` on `38.247.142.209`. The owner registers the property and enters the approved tenancy and finance records after activation. Tenant access uses individual invitations and grants for the correct tenancy. Follow the [owner setup guide](ACCOUNT_ACCESS.md#set-up-the-production-owner).

## Production release

- On 3 December 2026, release `0.9.4-8432a5a2` was activated in production. The runtime archive SHA-256 was `8432a5a273aea6f3f54722c136595bf634b28ab7edbaf312f0cbde0415e91bf7`. It was built from the `0.9.4` working tree based on `ff65f99f2b19b22434db31434e8bf260b090a9fc`; the changes were deployed from the verified local artifact.
- The release adds opt-in browser push for in-app team messages and tenant notices, per-device subscription settings under **Notifications → Push notification settings**, secure VAPID delivery, bounded retries and permission rechecks. Notifications contain a generic prompt and an opaque alert reference; message content is read after opening HOUZEY. The additive migration advances the SQLite schema from version 7 to 8.
- `npm run verify` passed 49 tests, the production build and compiled smoke check; `npm audit` reported zero vulnerabilities. A real Edge/WNS staging subscription received a team-message push, the notification body remained generic, and device opt-out removed the subscription and queued job.
- Production uses a separate VAPID key at `/etc/houzey/push-vapid.json` (root-owned, mode 0600), loaded as a systemd credential. The owner and each user must opt in separately on each browser/device; there were no production push subscriptions at cutover. In-app notifications remain available if browser permission or delivery is unavailable.
- Before cutover, the encrypted production snapshot was restored to an isolated file and migrated to schema version 8. The rehearsal retained 3 login accounts, 1 active owner and 1 property. Production is active on `/opt/houzey/releases/0.9.4-8432a5a2`; public readiness returned HTTP 200, SQLite `quick_check` passed, and `foreign_key_check` returned no issues. The live database still has 3 accounts, 1 active owner and 1 property.
- No Nginx change or reload was needed. The Houzey site configuration hash remained `cf12cccaffb92ae32ab88d5cef9e7ad4f1cad20978854ad993dfb47bdfd96ae6`; all 26 preexisting Docker containers and 15 networks remained present. The encrypted release snapshot remains at `/var/backups/houzey/push-pre-0.9.4-20261203.houzey`; its root-only key is at `/root/houzey-push-pre-0.9.4-20261203.key`.

- On 3 December 2026, release `0.9.3-a24e2e3f` was activated in private staging and production. The runtime archive SHA-256 was `a24e2e3fdf4806f72fc3a7e12cbc6164265f8eb2dcacf7425124afacf02a17cd`. The previous production release is `0.9.2-0b94b51c`.
- The release adds the phone navigation bar, direct property settings and first-property setup, and the tenant Rent, History, Statements and Help tabs. The schema and data path are unchanged.
- `npm run verify` passed all 46 tests, the build and the compiled smoke check. The dependency audit reported zero vulnerabilities. Seven Chrome scenarios against the exact build passed with fictional local accounts. They covered mobile and desktop navigation, owner setup, multiple properties, Finance, pending invitations and tenant isolation, alerts, Kiswahili and both Help form shortcuts.
- Private staging readiness and the app shell matched the candidate. The public HTTPS settings route served the matching shell, JavaScript, CSS, manifest and service worker, and public readiness passed. The production database file identity, Nginx configuration, containers, networks and neighboring route probes matched the preflight.

## Initial production release

- On 3 December 2026, release `0.9.2-0b94b51c` was installed under `/opt/houzey/releases` and enabled as `houzey.service`. The runtime archive was verified on the VPS with SHA-256 `0b94b51ca87fabf2db4a108bebb8580707e948a710ed0bd36cd3f37b00d08d31`. It was built from the working tree based on `ff65f99f2b19b22434db31434e8bf260b090a9fc`.
- The baseline suite passed 45 tests. The candidate passed 46 tests, including owner authorization and independent PayBill channel settings, as well as the production build, compiled smoke and dependency audit. No schema changes were required for this release.
- The exact HTTPS route serves the deployed app and redirects HTTP outside the ACME path. The public shell, JavaScript, CSS, manifest, service worker and offline page matched the release files. The Let's Encrypt certificate covers `houzey.mazaoyako.co.ke` and expires 3 March 2027. The targeted Certbot renewal simulation passed and its timer is active. The production and staging apps listen on loopback.
- After testing public asset transfers, compression was enabled for Houzey's static assets. The live Nginx configuration SHA-256 is `cf12cccaffb92ae32ab88d5cef9e7ad4f1cad20978854ad993dfb47bdfd96ae6`.
- The cutover audit matched the baseline for all 15 neighboring HTTPS hostnames and the fallback route. Existing Nginx files and site links, certificates, Docker containers and networks matched their predeployment fingerprints.
- Interactive owner provisioning, single-use link redemption, phone login, protected session cookies and the owner workspace passed on an isolated database using the deployed runtime. Production initially awaited owner activation before accepting real records.

## Launch scope

- Use the existing manual finance workflow. Approve each PayBill channel against the confirmed receiving account, import or transcribe receiving statements, and verify and allocate payments before issuing receipts. In **Settings → Integrations**, the owner can mark an approved channel as **BUNI onboarding pending** or return it to **Manual statements** using their current password. Both statuses use manual reconciliation. Bank-authorized payment events and transaction verification require the approved KCB BUNI contract and credentials for each channel.
- Tenant notices and alerts are delivered inside HOUZEY. Share activation and recovery links privately through the team's existing channels. **Bulk SMS** shows **Disabled** and **Provider not selected** until a provider is selected, configured and verified.
- Browser push is optional and user-controlled. Open the **Notifications** bell, then **Push notification settings**, to turn it on for the current device. Each owner, operator or tenant must grant browser permission on their own devices. Push content is generic; open HOUZEY to read the message or notice.
- This launch uses phone and password with existing session expiry, revocation, rate limiting and reviewed recovery. Privileged MFA and automated off-site backups are deferred under the agreed [launch acceptance scope](ACCEPTANCE_TESTS.md#manual-first-production-launch-scope).

## Server layout

| Resource | Production | Private staging |
| --- | --- | --- |
| systemd unit and user | `houzey.service` / `houzey` | `houzey-staging.service` / `houzey-staging` |
| Base directory | `/opt/houzey` | `/opt/houzey-staging` |
| Active release | `/opt/houzey/current` | `/opt/houzey-staging/current` |
| Environment file | `/etc/houzey/houzey.env` | `/etc/houzey-staging/houzey.env` |
| SQLite database | `/var/lib/houzey/pilot.sqlite` | `/var/lib/houzey-staging/pilot.sqlite` |
| Loopback listener | `127.0.0.1:4188` | `127.0.0.1:4189` |
| Access | Dedicated Nginx HTTPS site | SSH tunnel |

The deployments use the private Node executable at `/opt/houzey/runtime/node/bin/node`. Run one application process per SQLite database. Keep each data directory writable only by its service user and each release owned by root. Production uses `HOUZEY_LOCAL_PORT=4188`, `HOUZEY_LOCAL_DB=/var/lib/houzey/pilot.sqlite` and `HOUZEY_PUBLIC_ORIGIN=https://houzey.mazaoyako.co.ke` in the systemd environment file.

Use the checked-in [production systemd unit](../deploy/systemd/houzey.service), [temporary ACME site](../deploy/nginx/houzey-acme.conf), [HTTPS site](../deploy/nginx/houzey.conf) and [certificate reload hook](../deploy/nginx/houzey-nginx-reload).

## Release and routing

1. Record the release version, source revision and working tree state. Run `npm ci`, `npm run verify` and `npm audit`. Record the runtime archive checksum and verify it on the VPS before unpacking into `/opt/houzey/releases`. Use a separate production state directory and apply additive migrations through the application. For an upgrade with existing records, rehearse on an isolated copy and use the release snapshot procedure below.
2. Check authoritative DNS and confirm the A record points to `38.247.142.209`. Confirm port 4188 is free or belongs to the intended Houzey service. Save the enabled site list, existing config file fingerprints, container and network identities, and HTTPS probe results for neighboring sites. Recheck the effective Nginx configuration for an existing Houzey server block or certificate before adding the new site.
3. Start the production service and check `http://127.0.0.1:4188/live` and `/ready` with the `Host: houzey.mazaoyako.co.ke` header. The production app validates this header and uses the configured HTTPS origin for browser requests and session cookies.
4. Enable a dedicated Nginx site at `/etc/nginx/sites-enabled/houzey.mazaoyako.co.ke` linked to `/etc/nginx/sites-available/houzey.mazaoyako.co.ke`. Use `server_name houzey.mazaoyako.co.ke` on port 80. Serve `/.well-known/acme-challenge/` from `/var/www/houzey/acme` and return 404 for other requests during issuance. Check `nginx -t`, reload Nginx gracefully, then probe a temporary challenge file from outside the server. Issue a separate certificate with `certbot certonly --webroot -w /var/www/houzey/acme --cert-name houzey.mazaoyako.co.ke -d houzey.mazaoyako.co.ke`.
5. Keep the HTTP challenge location for renewals and redirect other HTTP requests to the canonical HTTPS hostname. On 443, reference that certificate's `fullchain.pem` and `privkey.pem` under `/etc/letsencrypt/live/houzey.mazaoyako.co.ke/`. Proxy to `127.0.0.1:4188`, pass the literal canonical `Host`, and overwrite `X-Real-IP` with Nginx's `$remote_addr`. Use the existing Certbot timer with a Houzey deploy hook that tests the Nginx config before a graceful reload for this certificate. Run `certbot renew --cert-name houzey.mazaoyako.co.ke --dry-run --non-interactive --agree-tos --no-random-sleep-on-renew` against this lineage.
6. Run `nginx -t` again and reload. Confirm the Houzey certificate name, trust chain and expiry over the public route without bypassing TLS validation. Check HTTP redirect, `/live`, `/ready`, `/api/v1/auth/status`, the app shell, referenced assets, manifest and service worker. Verify the production app port listens only on loopback. Compare neighboring site probes, existing configuration fingerprints and container and network identities with the preflight. Recheck `africa.detailskilonzo.com`, `sms.detailskilonzo.com`, `mazaoyako.co.ke`, `api.mazaoyako.co.ke` and `country.mazaoyako.co.ke`.
7. Hand over first-owner activation privately. Verify the approved owner and tenant accounts after activation, including secure session cookies and access to the correct property or tenancy. Use an isolated staging database for fictional records and role rehearsals.

## Rollback and release snapshots

On a failed first cutover, disable the Houzey enablement link, test the config and gracefully reload Nginx to restore prior routing. Stop `houzey.service`. Preserve the database, certificate and release for diagnosis. For subsequent releases, restore the prior `current` link only when its code can read the applied schema. Stop or pause Houzey during the switch, then rerun the health and browsing checks. Keep the latest valid database and any approved finance entries. Use a forward fix if earlier code cannot read them.

For changes to a populated database, use the [encrypted snapshot tool](FINANCE_RELEASE.md#local-encrypted-snapshot-and-restore) with an isolated restore path. A snapshot stored on this VPS can help recover from a bad change. VPS loss can also remove that snapshot. The existing tool supports snapshots up to 256 MB. See the [acceptance record](ACCEPTANCE_TESTS.md) for evidence still needed before full operational sign-off.

For the `0.9.4` release, the immediately previous application release is `0.9.3-a24e2e3f`. The migration to schema version 8 only adds push tables and indexes, so the earlier application can read the existing business tables during a code rollback. Preserve the VAPID key with the release state; replacing it would invalidate browser subscriptions. Keep the encrypted snapshot and key until the next verified backup cycle.

## Prior verified staging baseline

Staging ran `0.9.1-d55666d2` with runtime artifact SHA-256 `d55666d29dabdfa6ff1e99ef93f133afbb37fd66efee63789b066a43d037ff11`. Node.js 24.23.0 was verified against the distribution archive SHA-256 `2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369`. The baseline passed 45 tests, the Vite and Worker build, the compiled smoke check and `npm audit`. On the VPS, the staging health and asset checks and an isolated restore of its empty database passed. The deploy audit recorded 26 preexisting containers and unchanged networks and Nginx configuration.

The original HTTPS probe for the Houzey hostname selected the fallback certificate for `africa.detailskilonzo.com`. That probe preceded the dedicated production route. Keep this historical baseline separate from the production release evidence.
