# Android Dev Gateway session

Status: Design awaiting owner approval. Agent: Codex. Branch: codex/android-dev-gateway-session. Estimate: 5/10.

## Proposed scope

- Prove Cloudflare Access Managed OAuth for a signed Dev APK, with system browser, PKCE, state and an exact Dev callback. Keep the existing Access policy. Check service-token access, browser sign-in, and 401 behavior before enabling on any existing target.
- Send the Cloudflare bearer in Authorization and the separate Iqra bearer in a dedicated header accepted only by the authenticated native Dev path. Keep the existing native Google Drive login. Exchange a Google server authorization code for an install-bound Iqra session and verify that the accounts match.
- Protect native refresh credentials using Android Keystore-backed storage. Verify resume, expiry, sign-out, offline behavior and sign-in cancellation. Enable the bell and Settings Help Contact us after session verification.
- Validate both authorization layers before returning reader data. Do not embed provider credentials in the APK. Test mismatched accounts, invalid Access and revoked sessions with fixtures.
- After explicit provider approval and CI, prepare one signed Dev APK for an owner-run smoke. Submit a synthetic ticket and confirm its Admin reply reaches the Android inbox. Keep the web and existing Google Drive flows working.

Live Cloudflare, OAuth settings and APK acceptance are pending. The first provider change requires a separately scoped approval and rollback.
