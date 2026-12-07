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

Public OAuth IDs are centralized as defaults in `app/src/environments/deployment.ts`. The build wrapper validates environment overrides. Provide public origins with HTTPS and no trailing slash. Keep R2, signing, and service credentials in platform secret stores. Configure Cloudflare Access separately from Google sign-in.

## Remote sync configuration

`app/public/config/sync.json` ships with the web build, and every client reads it at start and when the app becomes visible, at most hourly. Edit it and deploy to slow sync down, pause uploads (`"uploads": false`) or stop automatic sync (`"autoSync": false`) during a Drive incident. Clients clamp every value to safe bounds and keep the last good file offline. Keys, defaults and bounds are in [Drive sync](architecture/sync-quota.md#remote-configuration). Native builds read their bundled copy unless the build sets `IQRA_SYNC_CONFIG_URL` to an HTTPS URL that allows the Capacitor origin through CORS, such as the production web origin's `/config/sync.json`.

## Android signing and public delivery

Apply the `android-apk` label to a pull request to build a debug APK for its current revision. Remove and reapply the label to build a later revision, or open **Actions › Android › Run workflow** and select the feature branch. The run uploads an `iqra-apk` artifact.

Every push to `main`, normally a merged PR, builds a signed production APK and publishes it as a GitHub release. The first build uses `v<version>`. Later builds without a version bump use `v<version>-build.<version code>`. Running Android by hand on `main` does the same. Configure the GitHub `production` environment.

The Android Dev workflow signs `io.github.ibrahimdiab1.iqra.dev`. It runs only by hand: Actions › Android Dev › Run workflow, normally on `develop`, also from GitHub Mobile. Each run publishes a pre-release `android-dev-<version>-build.<run>` with a direct `iqra-dev.apk` download, linked from the run summary. Configure the GitHub `development` environment with the independent `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` secrets and the preview Web client's `IQRA_GOOGLE_CLIENT_ID` variable. The Dev key uses alias `iqra-dev` and the same password for the keystore and key. Dev builds use a `-dev` version suffix and the workflow run number as the version code. Share its link, version, commit, and corresponding web preview for acceptance. Dev builds omit Firebase Analytics and the production update feed.

- Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. The package ID and signing certificate must match the Android OAuth registration.
- Variables `IQRA_GOOGLE_CLIENT_ID`, `IQRA_ANDROID_ORIGIN`, `ANDROID_VERSION_CODE_BASE`, `R2_ENDPOINT`, and `R2_BUCKET`. The base is 36, the last legacy workflow run number. Keep it fixed or raise it deliberately if CI is migrated again.
- R2 secrets `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` scoped to the downloads bucket. Attach a public custom hostname to that bucket and use it as `IQRA_ANDROID_ORIGIN`. Allow public GETs for the update manifest from the Capacitor origin through R2 CORS.
- A successful release attaches the signed `iqra.apk` to the private GitHub release. When `IQRA_ANDROID_ORIGIN` is configured, it also uploads `/android/<version>/iqra.apk`, `/android/iqra.apk`, and finally `/android/latest.json` to R2. The manifest contains version, version code, and SHA-256. The site hides the APK link when its build has no downloads origin.

## Verify and roll back

**Verify app** runs unit tests, a production web build, and two Playwright shards on PRs to `develop` and `main`, and on pushes to `main`. Check the PR runs before merging into `develop`. Cloudflare runs its branch preview build on the merged commit.

After web deployment, verify the entry page, direct routes, Google sign-in, opening and resuming a sample book, and offline reload. Check the relevant scenarios in the feature index. Roll back a web regression from Cloudflare Deployments, then revert or repair `main`. For a bad Android release, publish a corrected build with a higher version code and retain the previous versioned APK for diagnosis.

## Paused feedback service

The reader currently hides the feedback form. Before enabling it, configure the Worker email binding and rate limit, and set `FEEDBACK_FROM`, `FEEDBACK_TO`, and comma-separated `FEEDBACK_ALLOWED_ORIGINS` in Cloudflare. Use an exact allowlist for the environments that should send feedback. Run `node --test services/feedback/worker.test.mjs` from the repository root.
