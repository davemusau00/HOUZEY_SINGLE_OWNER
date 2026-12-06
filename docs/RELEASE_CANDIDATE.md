# HOUZEY release handoff

## Active production release

- Origin: `https://houzey.mazaoyako.co.ke`
- Release: `0.9.5-a267cf0`; source commit `a267cf0a8573f9d99693602a63616a249df103ec` on `refactor/v0.9.5-experience`.
- Runtime artifact: `/var/tmp/houzey-0.9.5-a267cf0.tar.gz`, SHA-256 `d49dab5318481819994537d85806458e6d1b4985139b5b455e2d16998bb5b86c`.
- Active directory: `/opt/houzey/releases/0.9.5-a267cf0`; `houzey.service` listens behind existing Nginx on loopback port 4188.
- Database: SQLite schema 9. This release adds no migration and did not reseed or replace production data.
- Previous code release: `/opt/houzey/releases/0.9.5-a19789a`. Rollback changes the release symlink and restarts `houzey.service`; preserve the live database.

## Evidence

The source passed `npm run verify` (74 tests, production build and compiled smoke), `npx playwright test` (11 Edge scenarios) and `npm audit --audit-level=low` (0 vulnerabilities). The isolated restored database passed integrity and foreign-key checks. A record-digest comparison matched 22 non-ephemeral application tables between the restored pre-release snapshot and production, including the property and access-control records. Restores intentionally invalidate sessions/recovery and clear push queue/subscription state; login throttles are transient and were excluded from equality comparison.

The packaged candidate passed loopback health, readiness, auth-status, shell, manifest, service-worker and offline probes; CSS/JS hashes matched the build. Public HTTPS probes returned 200 with TLS verification successful; HTTP redirects with 308. Nginx configuration hash and syntax remained unchanged. Neighboring site probes were unchanged.

## Remaining acceptance

This is the active v0.9.5 release record, not a declaration that the broader v1.0 launch gate is complete. The development branch's hosted CI passes 13 scenarios each in Chromium, Edge, Firefox and WebKit; that does not replace physical Android/iOS, real Safari or assistive-technology checks. Authenticated production owner/tenant walkthroughs, live KCB onboarding, approved SMS, printer hardware, customer-approved opening balances and two real monthly closes remain outstanding. Privileged MFA was explicitly deferred for the current manual-first scope; it is not represented as implemented.

The proposed v0.9.6 candidate has not been assigned an artifact or release tag. Slice 05 hardening and its remaining acceptance evidence are tracked in [implementation status](refactor-v0.9.5/IMPLEMENTATION_STATUS.md), [release validation](RELEASE_VALIDATION.md) and the [acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv).
