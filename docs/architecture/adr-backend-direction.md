# ADR: Storage, Drive access and backend direction

**Status.** Accepted in principle by the owner on 8 December 2026. The sync changes are being implemented ([issue #102](https://github.com/Iqra-platform/Iqra/issues/102)). Backend work has not started and needs its own scope and approval, as do provider changes.

## Context

Iqra stores books and reading data in the reader's own Google Drive (`drive.file` and `drive.appdata` scopes), and keeps reading fully usable offline. All Drive calls run on the device with a Google access token held by the client. Google's published limits as of 7 December 2026:

- **Per-minute quota.** 1,000,000 quota units per project and 325,000 per user. A listing costs 100 units, a download 200, a write 50 and a metadata read 5.
- **Daily egress.** 1 TiB per project, not yet enforced.
- **Standard tier.** Never billed. No quota increases.
- **Scaled tier.** Needs a billing account. Increases require a request and approval. Billing starts 1 April 2027, above daily free request counts per bucket: Light 20 M, Medium 7 M, Plus 4 M and Premium 1 M, at $0.10, $0.20, $0.25 and $0.50 per 1,000.

Sources: [Drive quotas](https://developers.google.com/workspace/drive/api/guides/quotas), [usage tiers](https://developers.google.com/workspace/guides/quota-usage-tiers), [pricing](https://developers.google.com/workspace/guides/quota-pricing).

A single user can use a third of the project's per-minute quota with their own token, which they can read from DevTools or a rooted phone. A few accounts can exhaust the per-minute quota for everyone, and on Scaled that becomes a bill.

## Decisions

1. **Keep bring-your-own-storage on Google Drive, local first.** The core reading experience stays free: reading, import, sync, progress, notes and highlights. Books are never hosted by Iqra. Other providers or paid storage come later behind the existing [Drive adapter](../../app/src/app/sync/drive-adapter.ts).
2. **Sync is checkpoint-based and quota-aware.** See [Drive sync](sync-quota.md). It is implemented in the client and needs no backend.
3. **Remote configuration: a static JSON file now.** It is served with the web app on the existing Cloudflare deployment (`config/sync.json`), or from `IQRA_SYNC_CONFIG_URL`. Values are clamped in the client.
   - Cost: $0.
   - Trade-off: a change needs a web deploy, measured in minutes.
   - **Workers KV** when changes must apply without a deploy or vary by cohort. 100,000 reads a day free, then $0.50 per million. Writes propagate eventually.
   - **Firebase Remote Config** is not chosen. It adds an SDK and a second control plane for features the static file covers, and it fits poorly with server-side enforcement later. It remains an option for A/B experiments.
4. **Google tokens: a token broker in the backend, before public launch.**
   - Refresh tokens live only in the backend.
   - Clients receive short-lived Google access tokens on request.
   - Book and sync traffic still goes directly from the device to Drive.
   - A transfer proxy (Cloudflare Worker with signed tickets) is deferred until a trigger below.
5. **Backend: Java 21 and Spring Boot 3 on Cloud Run.**
   - Scale to zero at launch, with startup CPU boost.
   - Min instances once real users are active.
   - Future services go in a separate organization repository.
6. **Database: PostgreSQL on Neon.**
   - Spring Data JPA, with **Liquibase** for migrations (the owner's preference).
   - Standard SQL only. No Neon-specific features in the schema.
7. **Durable Objects are deferred.** Use them only for strict per-user counters or coordination at the Cloudflare edge, such as rate limits in a transfer Worker. Postgres or the Cloudflare rate-limit binding covers launch needs.

## Token broker

| Component | Holds | Does |
| --- | --- | --- |
| Client (web, Android, later desktop) | Iqra session, and a Google access token in memory only | Starts Google consent. Sends the one-time code to the backend. Asks for a Drive token when its token is missing or within 5 minutes of expiry. Calls Drive directly |
| Google | Consent, refresh and access tokens | Issues tokens. Enforces the per-user and per-project quotas |
| Backend (Spring, Cloud Run) | Encrypted refresh tokens, users, sessions, issuance log | Exchanges the code. Verifies the ID token (issuer, audience, expiry). Issues the Iqra session. Refreshes and caches access tokens. Rate-limits issuance. Suspends and revokes accounts |
| Postgres (Neon) | Users, sessions, `drive_grants` (envelope-encrypted refresh token, scopes, status), `token_issuance` (user, time, hashed IP, client) | Audit and limits |
| Secret Manager or KMS | Key-encryption key, OAuth client secret | Never leaves the backend |

**Sign-in.**
1. Web uses the Google Identity Services code model in popup mode. The backend checks `X-Requested-With: XmlHttpRequest`.
2. Android requests a server auth code with the web client ID.
3. Desktop, later, uses the system browser with a loopback redirect and PKCE, and sends the code to the backend.
4. The backend exchanges the code with the client secret and stores the refresh token encrypted.
5. It returns an Iqra session:
   - **Web:** an opaque `__Host-` cookie, `HttpOnly; Secure; SameSite=Lax`, plus an Origin check on state-changing calls.
   - **Android:** a refresh token in Keystore-backed storage, rotated on each use, and a 10–15 minute access JWT in memory.

**Drive token.** `POST /v1/drive/token` requires a valid session, an active account and an issuance budget, for example 20 per hour per user. It returns a cached access token while one has more than 5 minutes left, so most calls cause no Google request.

**What the broker can and cannot stop.** A user who extracts their own access token can call Drive directly until it expires. Google issues access tokens for about an hour. Calls are limited to their own files and to Google's per-user quota. The broker turns unlimited, anonymous use into bounded, attributable use. Accounts can be suspended, tokens revoked through Google's revoke endpoint, and new issuance refused. Full enforcement requires the device never to hold a Google token, which is the transfer proxy.

**Before public launch.**
- Publish the OAuth consent screen to *In production*. In *Testing*, Google expires refresh tokens after 7 days.
- Google allows 100 refresh tokens per account per client. Reuse grants rather than re-consenting on every sign-in.

## Cold starts

Cloud Run keeps an idle instance for up to 15 minutes and then may scale to zero. The idle period cannot be configured. Only min instances keep one warm, and they are billed while idle. A new instance starts on the next request, which waits up to 3.5 times the average startup time or 10 seconds, whichever is greater ([autoscaling](https://docs.cloud.google.com/run/docs/about-instance-autoscaling), [min instances](https://docs.cloud.google.com/run/docs/configuring/min-instances)).

A Spring Boot JVM service typically takes several seconds from zero. This is an estimate: measure the first build.

Reduce it at no cost:
- Startup CPU boost, which Google reports cuts Java startup by up to 50%.
- No nested JARs: build the image with Jib.
- AppCDS.
- `-XX:TieredStopAtLevel=1`.
- Lazy initialization, only without min instances.
- Few auto-configurations.
- Spring AOT, or GraalVM native image if startup is still a problem ([Java tips](https://docs.cloud.google.com/run/docs/tips/java)).

Clients never block reading on the backend. A cold start delays only sign-in, token refresh and account features. Neon adds a few hundred milliseconds when its compute wakes after 5 idle minutes ([scale to zero](https://neon.com/docs/introduction/scale-to-zero)).

## Database portability and migrations

Neon is standard PostgreSQL. Moving to Cloud SQL, RDS, Supabase or a self-hosted server takes `pg_dump`/`pg_restore`, or logical replication for near-zero downtime, plus a connection-string change. Keep it that way:
- No vendor extensions beyond common ones such as `pgcrypto`.
- No branching in the schema itself.
- Liquibase changelogs in SQL or YAML, reviewed like code.
- Each change backward-compatible with the previous release: expand, migrate, then contract.

Liquibase is chosen over Flyway for the owner's experience. Both do the job, and Liquibase rollbacks and preconditions are useful. Do not mix the two.

## Security baseline

**Before public launch.**
- Token broker, as above.
- Lower the Drive per-user quota in Cloud Console, if the setting can be lowered.
- Project quota alerts at 50% and 80% of the per-minute limit.
- No secrets in the client. Only public OAuth client IDs and the restricted Picker key.
- Content Security Policy on the web app. No tokens in `localStorage`.
- Server-side validation and authorization for every backend endpoint.
- Subscription status from server-side verification with Google Play and the App Store.
- OAuth verification material: privacy policy, demo, scope justification.

**Phase 2 ([issue #103](https://github.com/Iqra-platform/Iqra/issues/103)).** Transfer proxy, edge rate limits, device and app attestation, anomaly detection, CSP hardening, a dependency audit and a penetration test.

## Triggers for deferred work

| Build | When |
| --- | --- |
| Transfer Worker with tickets (no Google token on devices) | Observed abuse, Google announces egress enforcement, or enrolment in Scaled |
| Durable Objects | A Worker needs strict per-user limits |
| Workers KV config | Config changes must not wait for a deploy |
| Min instances | Real users notice cold starts |
| Scaled tier | Peak minute above 50–60% of the project limit. Set `progressFlushMs`, quota caps and budget alerts first |

Leaderboard design is not decided and is out of scope here.
