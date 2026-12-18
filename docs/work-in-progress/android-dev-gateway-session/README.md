# Android Dev Gateway session

Status: Build 46 returned to Android after Access consent and showed a generic connection error. The follow-up APK exposes a non-sensitive failure stage and HTTP status for the next device check. Agent: Codex. Branch: codex/android-dev-gateway-session. Estimate: 5/10.

## Proposed scope

- Prove Cloudflare Access Managed OAuth for a signed Dev APK, with system browser, PKCE, state and an exact Dev callback. Keep the existing Access policy. Check service-token access, browser sign-in, and 401 behavior before enabling on any existing target.
- Send the Cloudflare bearer in Authorization and the separate Iqra bearer in a dedicated header accepted only by the authenticated native Dev path. Keep the existing native Google Drive login. Exchange a Google server authorization code for an install-bound Iqra session and verify that the accounts match.
- Protect native refresh credentials using Android Keystore-backed storage. Verify resume, expiry, sign-out, offline behavior and sign-in cancellation. Enable the bell and Settings Help Contact us after session verification.
- Validate both authorization layers before returning reader data. Do not embed provider credentials in the APK. Test mismatched accounts, invalid Access and revoked sessions with fixtures.
- After explicit provider approval and CI, prepare one signed Dev APK for an owner-run smoke. Submit a synthetic ticket and confirm its Admin reply reaches the Android inbox. Keep the web and existing Google Drive flows working.

Managed OAuth discovery returned 200. Browser Access still redirects and Gateway service authentication returned 200. The native route rejected an invalid credential with 403. Gateway Dev serves a0976b5a-32fb-4483-a66e-030d9012eb61. Rollback version is 6a7276ed-b4c0-49f9-b1dc-9194e9fc502c. Signed APK build 46 uses 65f7444. On-device Google server code exchange, notification delivery and support are pending.

Build 47 device acceptance returned gateway-502. Temporary sanitized Gateway Dev diagnostics recorded Google token endpoint HTTP 401 unauthorized_client. The APK build input used a different OAuth client ID than the live Gateway GOOGLE_CLIENT_ID binding. Build 48 uses the verified live public client ID. For subsequent Dev APK builds, set IQRA_DEV_GATEWAY_CLIENT_ID (GitHub development variable or workflow input) to the same public client ID as the Gateway GOOGLE_CLIENT_ID; keep the existing app sign-in client ID separate. Device acceptance and disabling temporary diagnostics are pending.

Build 48 reached Google native authorization but failed before the Gateway request. Owner relocated the Dev Android registration into the Gateway OAuth project. Future Dev builds use the same public Web OAuth client ID for native sign-in and Gateway authorization when provided. Build 49 adds safe Google API status codes for further device verification. Production uses its existing registration.

Build 49 completed Google exchange but failed at session acceptance. The Android HTTP adapter omitted the required Iqra-Native-Client header. Added it to all Android Gateway requests and a regression test for the distinct authorization headers. Device acceptance pending.

Owner confirmed build 50 works on Android Dev and requested merge. Temporary Gateway diagnostics disabled and all 29 binding names/types verified. Latest develop integration includes unrelated Admin improvements; rerun CI before merging. The live Gateway remains the owner-tested Dev candidate with diagnostics disabled.
