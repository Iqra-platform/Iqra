# Agent handoff | Plans, support and notifications

**Status:** Dev integration candidate · 2026-12-16. The reader UI and the single-PDF sync pilot share one protected in-memory Dev Gateway session. Reader feature flags ship disabled. The approved admin design remains the starting point for catalog management. [Open the HTML study](../../design/mockups/reader-communication.html) for the original mock with synthetic data.

## Read first
1. [Catalog](plan-catalog.md) owns lifecycle, compatibility, admin actions and publication.
2. [Contact](reader-contact.md) owns submission, validation, device disclosure, quotas and private replies.
3. [Notifications](reader-notifications.md) owns bell, channels, consent, badges and targeting.
4. [Architecture](../../system/target-architecture.md), [backend guidelines](../../system/backend-guidelines.md), [Gateway API](../drive-gateway/api.md), [ledger](../drive-gateway/reader-ledger.md) and [existing control plane](README.md).

## Baselines and ownership
Design branch codex/reader-communication-design, app base 3f98917. Admin study originally based on codex/admin-sync-settings at f80c4ca (app/admin, separate Angular entry). Backend reference [Draft #51](https://github.com/Iqra-platform/iqra-backend/pull/51) at 796df53 with its dependencies. Inspect current refs and dependencies first. These are reference snapshots, not evidence of deployment. Do not rebuild the existing settings console or assume the draft is merged. Keep the design in this app repository, server code in iqra-backend. Use distinct task branches and linked tracked handoffs per project rules. Check whether issue #31 gates any outbound per-reader mutation. This proposal does not decide it.

## Shared boundary
Proposed extension to the current signed service boundary, requiring architecture approval before server implementation. A deliberate reader action goes through the existing authenticated Gateway session and a narrowly scoped signed internal call to the Control Plane. Derive current account generation from the session, verify signature, method, route, body, freshness, replay and platform invocation authorization. Check active account ownership at the destination. No public admin endpoint for readers. No synchronous dependency in page changes, reading sync, Drive transfers or alarm backups. Support text is a new private data category, never extracted from books or reading state. Approve its location, deletion and retention explicitly before introducing it. If projection is behind, return retryable pending status without inventing a new account.

Admin requests require the existing Access JWT and database role check. Owner manages tiers, settings and sends. Support can read and respond to tickets only. Restrict mutations by scope, enforce CSRF protections where cookies apply, redact PII and tokens, audit actor/action/opaque references and safe diffs. Stable error codes, localized client messages. Use 400/422 for malformed/invalid input, 401/403 for session/role, 404 for inaccessible objects, 409 stale/reused keys, 413 oversize, 429 with Retry-After, 503 unavailable dependencies. Idempotency keys are scoped by caller, operation and normalized request digest with replay of the first committed result. Use account generation checks for delayed work and deletion tombstones.

## Ordered work packages for the implementing agent

| Work | Depends on | Output and focused verification |
| --- | --- | --- |
| A. Contracts and fixtures | Owner accepts scope and critical design | Pin payloads in packages/contracts/openapi, messages, limits.ts and generated clients. Add synthetic examples and clock, catalog, signed transport and push fakes. Verify compatibility and rejection paths before enabling anything. |
| B. Dynamic plans | A and current settings stack | Expand Liquibase and role grants in control-plane/src/main/resources/db/changelog. Extend org/iqra/controlplane/admin/ControlPatch.java, gateway/src/core/{types,control}.ts, adapters/crypto/access-jwt.ts, control object and contract consumers. Validate with populated Postgres + SQLite, stale revisions and old clients. Then change app/admin/settings.ts, settings.html and settings.smoke.mjs. |
| C. Inbox foundation | A | Implement account-scoped feed, read cutoff, preferences, deletion and private event dedup. Add small bell to app/src/app/pages/library/top.component.ts and desktop layout, localized page, offline cache and badge adapter using app/src/app/badges. Test initial restore, no duplicate badges, two devices and sign-out. No push provider needed. |
| D. Contact and support | A, C for reply delivery | Implement transaction, limiter and diagnostics allowlist, private thread, admin queue and notification in the same transaction. Add account/help entry, form, request detail, admin reply. Test concurrency and failure using real local PostgreSQL, then the end-to-end journey with synthetic requests. |
| E. Campaigns | B + C | Implement bilingual drafts, reusable plan picker, preview and confirmation, consent, recipient snapshot, in-app fanout and delivery outbox. Test dynamic plans, frozen audience, worker interruption, replay and deletion with synthetic targets. |
| F. Push and release checks | E, separate provider approval for live work | Exercise client permission denial, device rotation, dedup and delivery failures with fakes first. Review cost, privacy and provider selection. Stage only after explicit deployment approval. |

B and C can proceed independently after A. D can use fixtures for C. Initial Cloud Run configuration is a separate task. No dependency on a live provider for local contracts, UI or failure tests.

## Reader UI delivery

Reader feature flags stay off by default. On protected web Dev, sign in through the existing app and connect the same Google account to Iqra Gateway once at `/dev/gateway-sign-in`. The app resumes the existing Gateway cookie and enables the bell and Settings → Help → Contact us as soon as it verifies a matching account. Authentication calls bypass the app service worker so a rejected browser request stays distinguishable from an HTTP response. Reader communication remains scoped by Iqra session and the exact Dev origin. The native APK still needs its own protected Gateway session provider.

For a later general release, supply `COMMUNICATION_SESSION` through the Iqra-authenticated application provider using `gatewayReaderSession`. It requires a stable account ID, a Gateway access token and the current installation ID. The web preflight allows `Idempotency-Key` and exposes `Retry-After` for rate-limit feedback. Product news preferences keep their separate flag.

The reader UI supports All and Unread, support submissions with an 80-character title, and diagnostics disclosure for bugs. On Android the native plugin can report coarse OS version and device class. Device-local badges are stored by signed-in subject and combine with the inbox; their read state stays on this device. Native Gateway authentication and a device test are still required before enabling the Android UI.

For the first hosted test, use Dev only and require a signed-in reader behind Cloudflare Access. Use a dedicated Gateway workload identity for private Cloud Run. Verify unsigned and wrong-account calls fail, then send a synthetic ticket, reply from the dashboard and confirm that the same reader sees the notification. Keep campaign delivery disabled for the ticket smoke. The exact Dev origin and matching verified session keep global flags disabled during verification. Persistent cached feed, replay of offline read acknowledgements, cross-device badge awards and push registration remain separate work.

## Verification, rollout and rollback
- Each package owns the acceptance scenarios on its linked page. Test in packages/contracts/test, gateway/test, control-plane/src/test, adjacent Angular unit specs and app/e2e. Include Arabic/English, mobile browser, Android adapter fakes, keyboard focus, screen reader labels, signed-out, offline and empty states. Verify public response and database side effects, not snapshots alone.
- Prefer additive migrations and feature flags initially off. Exercise clean install, upgrade, rollback compatibility, outbox recovery and multi-device throttling. Record exact commit, commands, results, unresolved checks and dependency PRs in each handoff. Never use real accounts or books as test data.
- Stop new sends, new assignments or submissions independently on rollback. Preserve receipts, accepted tickets, existing entitlements, pending work and read state. A queued send needs explicit cancellation checks. A delivered push cannot be recalled. No destructive down migration.
- Approval gates: owner confirmation of proposed limits, disable/archive semantics and cross-service data boundary before committing contract/schema changes. Approve support retention, guest path, badge identifier sync and push provider before live processing. No billing, payment integration, production change, provider setup, IAM grant, Cloudflare write, merge or deployment is authorized by this handoff.
