# Contact us and private support

**Status:** Proposed · [Control plane](README.md) · 2026-12-14

## Scope and reader experience
The signed-in reader chooses idea or bug in Settings → Help → Contact us. Keep the draft locally on validation errors, offline, timeout and throttling. Assign a reference only after durable acceptance. My requests shows the account's history, replies and status. Anonymous submission, uploads, log bundles and email delivery are outside this proposal. A guest may draft and sign in to submit. Do not attach a guest draft to a different account automatically.

## Input contract
- Trim and normalize NFC, then count Unicode code points on both platforms. Subject is one line, 1–80 inclusive with a live counter. Reject whitespace-only, line breaks in subject and control characters. Body 1–2,000. Optional bug steps 0–1,000. Render all user text as plain text with automatic direction. Cap encoded JSON at 24 KiB before parsing. Do not truncate silently.
- For **bugs only** automatically show and include appVersion, deviceClass (phone/tablet/desktop/unknown), platform (Android/web/unknown), osVersion (coarse version or unknown). Example: Iqra 2.0, Android 15, phone. Use platform adapters, never guess unavailable values. Show the actual outgoing summary before sending in both languages. No checkbox. No model serial, device ID, detailed user agent, book data, filenames, email, logs or tokens. No metadata on ideas. Reject unexpected fields, invalid enums or version strings longer than 32 plain version characters. Treat metadata as untrusted.
- The reader can reply when details are requested. Changing a draft after an uncertain submission requires reconciling the original key first. A double tap cannot create two tickets.

## APIs and ownership
Follow the [shared trust boundary](communication-plan.md#shared-boundary). Proposed paths below use the existing API base. Reject caller-supplied account or role fields. Timestamps are UTC.

| Operation | Input and effect |
| --- | --- |
| POST /me/tickets | Idempotency-Key, kind, subject, body, optional steps and diagnostics per kind. 201 returns id, reference, status=new, createdAt, revision. |
| GET /me/tickets and GET /me/tickets/{id} | Latest first, cursor by updatedAt and ID. Detail includes thread. Unknown and foreign IDs both return 404. |
| POST /me/tickets/{id}/messages | Key, revision, body. Only needs_details → in_review, same account, same quota. |
| GET /admin/tickets and GET /admin/tickets/{id} | Owner/support. Filter status, kind and reference. Return diagnostics only on authorized detail. |
| GET /admin/tickets/{id}/customer | Owner/support. Load on explicit request using the existing ticket account relation. Return opaque account ID, join date, state, plan and up to 20 recent subscription records. Return 404 for absent or deleted accounts. Exclude email, provider identifiers and payment details. |
| POST /admin/tickets/{id}/updates | Key, revision, optional public reply and/or status. Persist reply, transition, audit metadata and one private notification atomically. 409 on stale revision. No empty updates. |

Default page 20, maximum 50. New → in_review, needs_details or closed. In_review ↔ needs_details. Allow close from either, and explicit staff reopen to in_review with reason. Requesting details requires a prompt. Reader cannot modify staff status. Status-only updates also appear in My requests. A reply without a transition keeps the current state. No public comments.

## Proposed PostgreSQL records
- support_tickets(id UUID PK, reference unique, account_id FK, kind, subject, steps, diagnostics JSONB, status, revision, created_at, updated_at). Index (account_id, updated_at, id) and (status, kind, updated_at, id).
- support_messages(id PK, ticket_id FK, ordinal, author_kind, staff_ref nullable, body, created_at). Unique (ticket_id, ordinal). Store the initial body as the first message. Never return internal staff identifiers to readers.
- support_receipts(account_id, key, request_hash, ticket_id, message_id, accepted_at, response_revision, response_status). PK (account_id, key), index (account_id, accepted_at). Keep at least the longest rate window and supported retry window. Proposed 7-day retry horizon. Prevent automatic resubmission after expiry. Policy approval required before storing live data.

## Server-enforced abuse protection
Recommended starting values across both kinds, devices and reader follow-ups combined. Fixed for all plans by default. Make policy editable by owner with the existing reason and revision controls.

| Key | Default | Allowed range |
| --- | ---: | ---: |
| support.cooldownSeconds | 60 | 10–3600 |
| support.perHour | 3 | 1–60 |
| support.perDay | 5 | 1–200 |

Require perHour ≤ perDay. Count accepted operations in rolling 1h and 24h windows using server time. No midnight reset. For every authenticated mutation, enforce an inexpensive Gateway attempt cap before expensive work, including invalid requests and repeats (proposed 20/min per account, shared across devices). This independent cap protects the service and never consumes ticket quota. No persistent raw IP profiling. The UI cooldown is advisory.

1. Check auth, size and schema. In one transaction lock the current account row, recheck active generation, then look up the account-scoped key. Same normalized request and target returns the original receipt without charging. Different payload or target returns 409.
2. Validate ownership and transition. Read indexed receipts under the same lock. When multiple rules block, compute the latest of last acceptance + cooldown, Nth most recent + hour and Mth most recent + day. Use strict window start exclusion. Return 429 SUPPORT_RATE_LIMITED, Retry-After rounded up in seconds and retryAt. Do not create rows or notifications on denial. Show a localized retry time and leave editing available.
3. Insert ticket or message, receipt and required state changes together. A failure rolls back quota. If the limiter store is down, return retryable 503 and preserve the draft. Never bypass enforcement.
4. Constrain logs to opaque IDs, result and timing. Clear user drafts on account change. Purge ticket text, diagnostics, messages, receipts and associated notification targets on account deletion. Support content is an explicit new data category requiring approval. Keep it out of Drive, analytics, audit payloads and reading sync.

## Acceptance and test targets
- 80 Arabic code points succeed, 81 fail even with a direct request. Test normalized accents, emoji, mixed direction, empty body, multiline title and oversize JSON. A bug on web with unknown OS remains submittable. Ideas cannot inject diagnostics.
- Two devices submit concurrently with distinct keys at the final slot. Exactly one succeeds. Test same-key retry after lost response, conflict on key reuse, rollback, one second before and exactly at expiry, fourth hourly and sixth daily submissions, independent accounts, restarts and policy updates.
- A different reader cannot list, open or reply to a ticket or see its update. A stale agent cannot overwrite a reply. Deletion racing a reply leaves no visible record. Offline retry preserves the draft.
- Test targets: app/src/app/profile and settings, app/e2e, gateway/test and control-plane/src/test in [the implementation handoff](communication-plan.md).

The web mutation transport bypasses the Angular service worker so the browser reports networking failures directly. Cross-origin submission requires both the Gateway and Cloudflare Access preflight to allow the existing Idempotency-Key header. Retrying uses the original key.
