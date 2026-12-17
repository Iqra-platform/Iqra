# Reader notifications and targeted campaigns

**Status:** Proposed · [Control plane](README.md) · 2026-12-14

## Scope and behavior
A small outlined bell at the opposite end of the existing Library brand row, mirrored in RTL. Keep a 44×44 touch target with a 20–22px icon. One dot if unread, accessible localized count and visible focus. No extra toolbar, no category strip. Only **All** and **Unread**. Latest first, source and time on the row. An item opens the appropriate existing badge, request or approved internal destination. Never render HTML or arbitrary external URLs. Preserve local reminders and existing badge celebrations.

Badge awards are derived from synced achievements after a session. Existing earned levels at first installation form a baseline. Deduplicate by account + badge track + level or special ID. Recomputing after restore must not re-celebrate all levels. A badge event is informational and grants no privilege. Keep guest awards local. Signed-in readers may sync a minimal badge identifier and award time, subject to privacy approval. No reading evidence or texts. Support updates are private, durable inbox items. Use [ticket authorization](reader-contact.md) again on open.

## Campaign lifecycle
Owner drafts Arabic and English title (1–60) and body (1–240), selects internal destination, channel, plan and account age. Both languages required. Campaign locale follows the reader app language, independent of console language. Age uses server UTC elapsed time at the cutoff. Suggested bands [0,7), [7,30), [30,infinity) days or unrestricted. AND across criteria. Any plan or one stable [plan code](plan-catalog.md), including existing subscribers on disabled plans. No filter by book, note, email or reading content.

1. Preview both locales, channel, matching accounts, push-enabled accounts and eligible devices separately. Unique reach is the union. A dual-channel campaign targeting 2,200 eligible accounts with 1,408 push-enabled reaches at most 2,200 accounts. Never report provider acceptance as receipt.
2. Confirm a versioned audience with an expiring preview and an additional explicit all-readers confirmation. Reject empty targets, changes to draft or audience, expired preview or another admin's stale revision. Freeze the reviewed eligible IDs in bounded pages with a consistent cutoff and a deduplicated audience digest. Do not expose IDs to the console. Expire abandoned previews. Show sample locale and consent exclusions.
3. At dispatch only remove recipients who have opted out, lost eligibility, changed plan out of scope or been deleted. Never add late signups. Check consent again before each push. In-app creates one feed item. Push-only creates no permanent feed item. Both use one logical ID and open the same item. If permission is absent, both still gives an in-app entry. Push-only skips that device. Never ask for browser/OS permission on launch.
4. Dispatch through bounded asynchronous batches. Store campaign text once. Durable outbox with unique delivery keys, claim leases, capped retries with backoff and jitter for transient failures, permanent invalidation of revoked tokens, inspectable final failures. Retry only incomplete work. A lost provider acknowledgement may duplicate push delivery. Reuse collapse IDs where supported and deduplicate navigation locally. Do not promise exactly-once provider delivery.
5. Support replies stay available when product news is off. Show a generic lock-screen message for private events. No ticket body, book, badge evidence or identity in push. Readers can opt out of product news across both channels and manage device permission separately. Disconnect tokens on sign-out, rotation, revocation or deletion. Revalidate ownership before opening on a different signed-in account.

## Proposed data model
PostgreSQL via [the shared boundary](communication-plan.md#shared-boundary). No inbox scan on page changes.

| Record | Fields and indexes |
| --- | --- |
| campaigns | id, revision, creator, localized_copy, internal_target, filters, channel, state, cutoff, preview_expiry, audience_digest, confirmed_at. States draft → preview → queued → sending → completed/partial/failed. Immutable content after confirmation. |
| campaign_targets | campaign_id + account_id PK, preview_revision, locale, eligibility, dispatch_state. Unique accounts, indexed for bounded claims. Purge abandoned previews. |
| inbox_items | id, account_id, source, source_key, campaign_id or ticket_id or badge_ref, created_at, read_at. Unique (account_id, source, source_key), keyset index (account_id, created_at, id) and unread partial index. Reference text instead of duplicating it. |
| notification_preferences | account_id PK, news_enabled, locale, revision. Device permissions remain per installation. |
| push_devices | installation_id, account_id, provider, token_ciphertext, token_hash unique per provider, consent, locale, updated_at, revoked_at. Never log tokens. |
| delivery_outbox | id, event_key, installation_id, payload_ref, attempts, state, next_attempt, lease_until, safe_error. Unique (event_key, installation_id). No sensitive payload in queue messages. |

Limit fanout to an owner-approved ceiling. Measure preview rows, storage and writes per recipient at scale before enabling broadcasts. Pending retention, provider, expiry, costs and deletion policy require review before live use. Purge account-scoped targets, reads, preferences, outbox entries and devices on deletion. Preserve only non-identifying aggregates where approved.

## Proposed APIs
- GET /me/notifications?unread=true&cursor=… returns items, nextCursor, unreadCount and a server cutoff. Omit unread for All. Default 20, max 50. POST /me/notifications/read accepts owned IDs or a server-issued through cursor. Idempotent, monotone read state. New arrivals after cutoff remain unread. Foreign IDs never reveal existence.
- PUT /me/notifications/preferences updates language/news with revision. PUT and DELETE /me/push-devices/{installationId} bind or unregister only the current authenticated installation. POST /me/notifications/badges accepts a known stable badge reference with an idempotency key, subject to the privacy gate above.
- POST /admin/campaigns creates a draft. PUT /admin/campaigns/{id} edits a draft. POST .../{id}/preview, POST .../{id}/send with preview revision, confirmation and idempotency key. Return 202 with job ID. GET .../{id} returns status and separate accepted, skipped, failed and opened counts when available. Use 409 for stale state and 422 for invalid content or empty audience.
- Refresh on inbox open, foreground if stale or a push hint. Suggested foreground minimum 5 minutes, configurable 60–3600 seconds. No background polling loop or extra Control Plane request on a reading change. Cache by account, merge offline reads on reconnect, clear on logout. Show stale/empty/error states distinctly.

## Local implementation

Signed-in readers can see newly celebrated badges from this device in the same inbox. Device-local badges use their own reviewed ID set for mark-all and never call an award endpoint. The signed-in subject scopes these records locally. They are hidden on account switch. Only the actual recently completed session can add a notice.

The first in-app campaigns use explicit per-account consent and a small capped audience. Drafts for other channels remain editable. The exact Dev cap and enabling gate are in the backend implementation handoff. An approved provider, asynchronous large-audience delivery, guest awards in the feed and synced badge events remain open.

## Acceptance and tests
Verify only two filters, badge replay, RTL header and screen reader count, multi-device reads, stale mark-all, signed-out account switch, opted-out and denied permission paths, 7/30-day exact boundaries, renamed plan targeting, bilingual preview, stale confirmation, double send, permanent and transient provider failures, partial retry and account deletion during queue delay. Use synthetic fixtures, fake clock and a fake push adapter. See [handoff](communication-plan.md) for paths and dependencies.

The reader bell opens an anchored inbox on the current screen. All and Unread share the existing feed logic. Rows show the title, source, relative age and a short preview. Escape, outside clicks and the close button dismiss the list. The standalone route still resolves existing links.
