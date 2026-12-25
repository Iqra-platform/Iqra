# Operations and configuration

## Cloudflare web

Production uses Worker `iqra` and branch `main`. Acceptance testing uses the same Worker’s `develop` branch preview, expected at `https://develop-iqra.ibrahim0diab.workers.dev/`. Use the stable branch alias shown in Cloudflare. Set the Worker’s root directory to `app`. Enable preview builds for `develop` in Workers Builds. In Worker Access, select **Previews only** after completing Cloudflare Zero Trust setup. This protects all branch previews and keeps the production Worker public. Other branch previews can be used for review.

| Setting | Production (`main`) | Acceptance testing (`develop`) |
| --- | --- | --- |
| Build | `npm run build -- --configuration production --base-href /` | Same |
| Deploy | `npx --yes wrangler@4.169.0 deploy` | `npx --yes wrangler@4.169.0 preview --config wrangler.jsonc` |
| Node | `NODE_VERSION=24.22.3` | Same |
| OAuth | `IQRA_GOOGLE_CLIENT_ID` for the live hostname | Separate web client authorized for the `develop` preview hostname |
| Downloads | `IQRA_ANDROID_ORIGIN` when public distribution is live | Omit until needed |

Set the preview OAuth ID in the Preview build configuration and allow the stable `develop` origin on that Google client. Check that the preview prompts for Access and production opens directly. Use test accounts on the preview.

Set the root directory to `app` in **Builds → Previews Base** as well as in **Builds → Production**. If a branch preview already exists, select it in the Worker’s environment menu and check **Settings → Builds** for its own root and preview command. After changing build settings, trigger a fresh build from Git. Retrying an earlier Cloudflare build can reuse its original root and commands.

When switching from the old `pilot` branch, add the `develop` origin to the existing preview OAuth client in Google Cloud and to the Picker API key’s website restrictions if Picker is enabled. Trigger a `develop` preview build and verify the deployed commit, Access, and Google sign-in. Once the replacement preview is verified and any open promotion PR from `pilot` is superseded, retire the old branch, its preview build filter if configured, and its old allowed origin.

The Dev debug screen is on only in the `develop` preview, other branch previews and the Android Dev APK. `scripts/build.mjs` turns it on when `WORKERS_CI_BRANCH` (set by Workers Builds) is anything but `main`, or when `IQRA_CHANNEL=dev`. Production builds compile it off. To open it, shake the phone, add `?debug=1`, or tap the version in Settings › About seven times.

Public OAuth IDs are centralized as defaults in `app/src/environments/deployment.ts`. The build wrapper validates environment overrides. Provide public origins with HTTPS and no trailing slash. Keep R2, signing, and service credentials in platform secret stores. Configure Cloudflare Access separately from Google sign-in.

## Android signing and public delivery

Apply the `android-apk` label to a pull request to build a debug APK for its current revision. Remove and reapply the label to build a later revision, or open **Actions › Android › Run workflow** and select the feature branch. The run uploads an `iqra-apk` artifact.

Every push to `main`, normally a merged PR, builds a signed production APK and publishes it as a GitHub release. The first build uses `v<version>`. Later builds without a version bump use `v<version>-build.<version code>`. Running Android by hand on `main` does the same. Configure the GitHub `production` environment.

The Android Dev workflow signs `io.github.ibrahimdiab1.iqra.dev`. It runs only by hand: Actions › Android Dev › Run workflow, normally on `develop`, also from GitHub Mobile. Each run publishes a pre-release `android-dev-<version>-build.<run>` with a direct `iqra-dev.apk` download, linked from the run summary. Configure the GitHub `development` environment with the independent `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` secrets and the preview Web client's `IQRA_GOOGLE_CLIENT_ID` variable. The Dev key uses alias `iqra-dev` and the same password for the keystore and key. Dev builds use a `-dev` version suffix and the workflow run number as the version code. Share its link, version, commit, and corresponding web preview for acceptance. Dev builds omit Firebase Analytics and the production update feed.

- Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. The package ID and signing certificate must match the Android OAuth registration.
- Optional `IQRA_CONFIG_ORIGIN` for native remote configuration in both Android workflows. Defaults to the public production web origin `https://iqra.ibrahim0diab.workers.dev`; use an HTTPS origin with no trailing slash or path. Keep it public and independent of `IQRA_ANDROID_ORIGIN` (APK/update distribution). The app fetches `/config/v1.json` without credentials. The S2 `/config/*` asset headers allow `https://localhost` and revalidate via `Cache-Control: no-cache`. After owner-approved production promotion, verify by an anonymous GET with `Origin: https://localhost` and check for JSON, CORS and cache headers before Android acceptance.
- Variables `IQRA_GOOGLE_CLIENT_ID`, `IQRA_ANDROID_ORIGIN`, `ANDROID_VERSION_CODE_BASE`, `R2_ENDPOINT`, and `R2_BUCKET`. The base is 36, the last legacy workflow run number. Keep it fixed or raise it deliberately if CI is migrated again.
- R2 secrets `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` scoped to the downloads bucket. Attach a public custom hostname to that bucket and use it as `IQRA_ANDROID_ORIGIN`. Allow public GETs for the update manifest from the Capacitor origin through R2 CORS.
- A successful release attaches the signed `iqra.apk` to the private GitHub release. When `IQRA_ANDROID_ORIGIN` is configured, it also uploads `/android/<version>/iqra.apk`, `/android/iqra.apk`, and finally `/android/latest.json` to R2. The manifest contains version, version code, and SHA-256. The site hides the APK link when its build has no downloads origin.

## Verify and roll back

Both `Iqra` and `iqra-backend` run under the **Balanced** CI/CD quota policy (adopted 2026-12-25) so the organization fits comfortably inside GitHub Free's shared private quota (**2,000 Linux minutes/month** and **500 MB** artifact storage).

### CI/CD quota policy

| Repository | Workflow | Branch / Trigger (Balanced — active) | Mode | Duration / Billed | Notes |
| --- | --- | --- | --- | --- | --- |
| `Iqra` | `verify.yml` (`verify` job) | PR to `develop`/`main` (ignores `docs/**`, `**/*.md`, `LICENSE`, `app/admin/**`, and `labeled` events) + `workflow_dispatch` | Auto / Manual | ~1–1.5 min / **2 min** | Unit tests + production web build. No redundant `push: main` run. |
| `Iqra` | `verify.yml` (`browser` job) | Promotion PR to `main`, `run-e2e` label on any PR, or `workflow_dispatch` | Auto on `main` PR / Manual | ~7.5–8 min / **~8 min** | Single non-sharded Playwright job. Day-to-day PRs run affected specs locally. |
| `Iqra` | `verify-admin.yml` | PR to `develop`/`main` touching `app/admin/**`, `app/angular.json`, `app/package*.json`, or workflow + `workflow_dispatch` | Auto / Manual | ~50–75 s / **1–2 min** | Builds admin, runs edge tests and `settings.smoke.mjs`. |
| `Iqra` | `deploy-admin-dev.yml` | `push` to `develop` (path-filtered) + `workflow_dispatch` | Auto / Manual | ~43–48 s / **1 min** | Deploys `iqra-admin-dev` Worker. |
| `Iqra` | `android-dev.yml` | Selected branch (normally `develop`) via `workflow_dispatch` | Manual only | ~1.8–2.2 min / **2–3 min** | Builds and publishes signed Dev pre-release APK. |
| `Iqra` | `android.yml` | `push` to `main` (release), `android-apk` label on PR, or `workflow_dispatch` | Auto on `main` / Manual | ~2.3–2.5 min / **3 min** | Release publish is merged into `apk` (no extra job minute or prod artifact). Debug APK artifacts expire in 7 days. |
| `iqra-backend` | `verify-gateway.yml` | PR to `develop` touching `gateway/**`, `packages/**`, `test/**`, root config/lockfile, or workflow + `workflow_dispatch` | Auto / Manual | ~30–48 s / **1 min** | Gateway + `@iqra/contracts` checks. No duplicate `push: develop` run. |
| `iqra-backend` | `verify-control-plane.yml` | PR to `develop` touching `control-plane/**`, `packages/contracts/**`, or workflow + `workflow_dispatch` | Auto / Manual | ~1–1.5 min / **1–2 min** | Uses Gradle cache; `postgres-schema` artifact retention is 3 days. No duplicate `push: develop` run. |
| `iqra-backend` | `deploy-gateway-dev.yml` | `push` to `develop` (path-filtered) + `workflow_dispatch` | Auto / Manual | ~29–43 s / **1 min** | Runs Gateway lint/typecheck/test and deploys `iqra-gateway-dev`. |
| `iqra-backend` | `deploy-control-plane-dev.yml` | `push` to `develop` (path-filtered) + `workflow_dispatch` | Auto / Manual | ~2.5–2.9 min / **3 min** | Uses Gradle cache (may drop toward ~2 min warm), tests, builds container, and deploys `control-plane-dev`. |

- **Note on web builds:** `Workers Builds: iqra` runs on Cloudflare (~58 s) and uses **0** GitHub Actions minutes. GitHub bills each Actions job rounded up to the nearest whole minute.

- **Why Balanced:** Before this change, both repos together ran ~4,900–5,300 billed minutes/month (~3,800–4,100 in `Iqra` and ~1,100–1,200 in `iqra-backend`), more than 2.5× the free org quota. Balanced cuts expected usage to ~550–900 minutes/month while keeping fast PR checks, release E2E gating, and automated Dev/Prod deploys.
- **Local checks before PR:** In `Iqra` (`app/`), run focused unit specs (`npm test -- --watch=false`) and relevant Playwright specs (`npm run e2e -- e2e/<spec>.spec.ts`), or `npx ng build admin && node --test admin/edge/*.test.mjs && node admin/settings.smoke.mjs` for admin changes. Add the `run-e2e` label on a PR when you want full CI Playwright on `develop`. In `iqra-backend`, run `npm run lint && npm run typecheck && npm test` (plus `-w @iqra/contracts`) for Gateway changes and `./gradlew test` in `control-plane/` (requires Java 21 + Docker) for Control Plane changes.
- **Ultra-Economy fallback (documented for future use):** If monthly org usage approaches 2,000 minutes (or a heavier sprint spikes PR volume), switch `verify.yml`, `verify-admin.yml`, `verify-gateway.yml`, and `verify-control-plane.yml` to `workflow_dispatch` only, run all checks locally (plus Cloudflare branch previews), optionally move `deploy-admin-dev.yml` to Cloudflare Workers Builds, and trigger `android-dev.yml` only for milestone acceptance builds. That leaves only automated deploys and production Android releases (~260–410 minutes/month total across both repos).

Check the relevant PR runs before merging into `develop`. Cloudflare runs its branch preview build on the merged commit.

After web deployment, verify the entry page, direct routes, Google sign-in, opening and resuming a sample book, and offline reload. Check the relevant scenarios in the feature index. Roll back a web regression from Cloudflare Deployments, then revert or repair `main`. For a bad Android release, publish a corrected build with a higher version code and retain the previous versioned APK for diagnosis.

## Paused feedback service

The reader currently hides the feedback form. Before enabling it, configure the Worker email binding and rate limit, and set `FEEDBACK_FROM`, `FEEDBACK_TO`, and comma-separated `FEEDBACK_ALLOWED_ORIGINS` in Cloudflare. Use an exact allowlist for the environments that should send feedback. Run `node --test services/feedback/worker.test.mjs` from the repository root.

## Backend Dev proof of concept

The [E0.5 setup card](https://github.com/Iqra-platform/Iqra/blob/152481b/docs/plans/backend/epics/E0-foundations.md#e05-environments-and-external-setup-owner-actions) covers a separate Dev stack for the [backend repository](https://github.com/Iqra-platform/iqra-backend). Start from the checklists below. Every external action requires owner approval for the named environment. Grants, exposure, destructive changes and billing-disable activation require a second explicit approval immediately before applying them. Record the approval and later verification in [issue #130](https://github.com/Iqra-platform/Iqra/issues/130).

| Stage | Proposed Dev change and purpose | Verify after approval | Recovery |
| --- | --- | --- | --- |
| Domain and DNS | Confirm the domain, registrar and registration/renewal cost. Reserve names for app, API and admin. Add only `app-dev.<domain>` and `api-dev.<domain>` for the proof of concept. Keep the existing app preview until the replacement works. | Check TLS, routing and the exact app origin used by OAuth and CORS. | Revert the Dev DNS or route change and return to the existing preview. The domain purchase carries its own terms and cost. |
| Google OAuth and APIs | Create a separate, unbilled OAuth Dev project. Enable Drive and Calendar, configure the consent screen in Testing, and add the designated synthetic test users. Create a confidential Web client and allow only the selected Dev HTTPS origins and exact callback URI from E1. Confirm the quota metric in the console before setting the planned **10,000 units per user per minute**. Request Calendar permission incrementally. | Verify the OAuth project has no billing account, the test allowlist is correct, the quota uses the intended unit, and a synthetic PDF can later sync. | Revert the specific Dev quota, client or test-user change. Use a Dev-only recovery grant when test consent expires. |
| Cloudflare Worker and queue | Use `iqra-gateway-dev` on Workers Free. Prepare Dev-only `cp-inbox-dev` and `cp-inbox-dlq-dev` for the queue path. Add SQLite Durable Object bindings `READER_LEDGER`, `GOVERNOR` and `CONTROL` when the matching classes are implemented and exported. Wire Dev producer and consumer bindings explicitly. | Confirm the approved Dev route reaches the health-only Worker. Verify fresh Dev namespace names and queue isolation once the adapters are ready. The Free plan's queue retention is 24 hours, so test longer outages as a separately scoped case. | Remove the Dev route or disable the Dev consumer first. Leave namespaces and queues in place until their contents and dependencies have been reviewed. |
| Neon | Create the Free project `iqra-control-dev` without adding a payment method. Choose a region near Cloud Run. Use a direct TLS connection for the Liquibase bootstrap and migrations. Use separate least-privilege logins for the migration job and app. | Check effective roles and schema history. With the app login, verify that writes to `audit_log` are append-only. | Stop the Dev service and follow the tested schema recovery or restore procedure. Deleting the database requires separate approval. |
| Cloud Run and billing | Create a separate billed control-plane Dev project and an IAM-authenticated `control-plane-dev`. Use request-based billing, min 0 and max 1 instances, concurrency 80, 1 vCPU, 512 MiB and a 30-second timeout. Configure the project-scoped USD 5 budget and email thresholds at 20%, 50% and 100%. Propose a simulated billing-disable notification path separately. | Confirm the limits and absence of an anonymous invoker. Verify an unauthenticated request is denied, an authorized health probe succeeds, the budget is scoped to the control-plane project and the OAuth project remains unbilled. A budget alert does not guarantee a hard cost cap. | Roll back or stop the Dev revision, revoke only the approved Dev grant and restore the previous budget configuration. Keep billing-disable automation in simulation pending a separate activation decision. |
| Secret inventory | Create dedicated Dev secret entries for `GOOGLE_CLIENT_SECRET`, `ROUTING_SECRET`, `TOKEN_KEY_v1`, `JWT_ED25519_v1` and `CP_HMAC_KEY_v1` in the relevant platform stores. The Gateway receives the OAuth and Ledger keys. Both services receive the same Dev HMAC key. Keep runtime and migration database credentials in separate Secret Manager entries. Treat these as proposed names until the service bindings land. | Compare names to the staged bindings, verify least-privilege access and record names only. | Revert the binding reference to the last known working version. Routing and encryption key changes require a recovery plan for existing Dev reader rows. |
| Test data | Use dedicated synthetic reader accounts, distinct synthetic books and a synthetic administrator if required. Store credentials in the approved secret store. | Verify isolated Drive folders, separate Dev grants and access to the PoC test fixtures. | Remove test credentials or fixtures only under the approved cleanup scope. |

### Decisions and deployment order

1. Confirm the Dev domain and region before issuing credentials. OAuth Testing consent may require re-consent for long-running synthetic tests. Verify the exact E1 callback and PKCE request fields at M0 before creating the client and wiring the app. E1 currently mentions `codeVerifier`, while the merged E0.2 sign-in schema omits it.
2. The current backend can serve the Gateway health route. Durable Object exports, queue consumer and authenticated control-plane health still need a deployable implementation. A health-only Worker deployment can validate routing independently, subject to the stage approval.
3. Before opening the Cloudflare-to-Cloud Run path, confirm which workload identity will obtain a Google-signed ID token for the Dev service audience. Verify network reachability separately from IAM. The queue's application HMAC authenticates the payload at the service, while Cloud Run IAM checks the invoker independently. Document the approved identity, then test allowed and denied requests; avoid attaching a public invoker.
4. After successful setup, record the Gateway health URL, build commit, control-plane authenticated health result, database migration verification, secret names and synthetic fixture status in the E0.5 issue. Confirm the E0.2 contracts, E0.3 ports and E0.4 schema during M0 review before the dependent implementation lanes use them.

[E0.4 migration instructions](https://github.com/Iqra-platform/iqra-backend/blob/27f0dd4/control-plane/src/main/resources/db/changelog/README.md) · [Cloudflare Queue limits](https://developers.cloudflare.com/queues/platform/limits/) · [Durable Object class configuration](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) · [Neon direct and pooled connections](https://neon.com/docs/connect/connection-pooling) · [Cloud Run service authentication](https://docs.cloud.google.com/run/docs/authenticating/service-to-service) · [Google Cloud budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets)

### Gateway sign-in check

The protected Dev Worker is on version 2 with the SQLite Reader Ledger bound and auth disabled. To prepare the web test build, set the public `IQRA_DEV_GATEWAY_CLIENT_ID` build variable for the Dev environment only. The diagnostics route is `/dev/gateway-sign-in` at the approved Dev web origin. Sign into Cloudflare Access from the page’s Gateway link, then use the Google Popup, refresh and sign-out buttons. After a page reload, use Refresh session to exercise the HttpOnly cookie independently of the access token.

Before running the test, the owner must approve configuring Access to answer CORS preflights for the exact app origin, installing the Dev Gateway secrets and enabling the API. This setting responds to OPTIONS while the requests that read or mutate the reader keep their existing Access rules. The test does not change the app’s normal sign-in path.
