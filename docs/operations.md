# Operations and configuration

## Cloudflare web

Production uses Worker `iqra` and branch `main`. Pilot uses a dedicated Worker `iqra-pilot` and branch `pilot`. Set each Worker’s root directory to `app` and disable its non-production branch builds. Enable Cloudflare Access for all traffic on the Pilot Worker. Keep the production Worker public.

| Setting | Production | Pilot |
| --- | --- | --- |
| Build | `npm run build -- --configuration production --base-href /` | Same |
| Deploy | `npx --yes wrangler@4.169.0 deploy` | `npx --yes wrangler@4.169.0 deploy --config wrangler.pilot.jsonc` |
| Node | `NODE_VERSION=24.22.3` | Same |
| OAuth | `IQRA_GOOGLE_CLIENT_ID` for the live hostname | Separate web client authorized for the pilot hostname |
| Downloads | `IQRA_ANDROID_ORIGIN` when public distribution is live | Omit until needed |

If Cloudflare’s Git integration requires a default Wrangler file matching the Worker name, select the pilot config with its Deploy command or use a dedicated pilot Wrangler environment. Confirm the deploy check and open the pilot URL in a private browser before enabling the promotion workflow.

Public OAuth IDs are centralized as defaults in `app/src/environments/deployment.ts`. The build wrapper validates environment overrides. Provide public origins with HTTPS and no trailing slash. Keep R2, signing, and service credentials in platform secret stores. Configure Cloudflare Access separately from Google sign-in.

## Android signing and public delivery

The Android workflow builds debug APKs for relevant PRs and signs production tags. Configure the GitHub `production` environment.

- Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. The package ID and signing certificate must match the Android OAuth registration.
- Variables `IQRA_GOOGLE_CLIENT_ID`, `IQRA_ANDROID_ORIGIN`, `ANDROID_VERSION_CODE_BASE`, `R2_ENDPOINT`, and `R2_BUCKET`. The base is 36, the last legacy workflow run number. Keep it fixed or raise it deliberately if CI is migrated again.
- R2 secrets `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` scoped to the downloads bucket. Attach a public custom hostname to that bucket and use it as `IQRA_ANDROID_ORIGIN`. Allow public GETs for the update manifest from the Capacitor origin through R2 CORS.
- A successful release creates a private GitHub release record and uploads `/android/<version>/iqra.apk`, `/android/iqra.apk`, and finally `/android/latest.json`. The manifest contains version, version code, and SHA-256. The site hides the APK link when its build has no downloads origin.

## Verify and roll back

After web deployment, verify the entry page, direct routes, Google sign-in, opening and resuming a sample book, and offline reload. Check the relevant scenarios in the feature index. Roll back a web regression from Cloudflare Deployments, then revert or repair `main`. For a bad Android release, publish a corrected build with a higher version code and retain the previous versioned APK for diagnosis.
