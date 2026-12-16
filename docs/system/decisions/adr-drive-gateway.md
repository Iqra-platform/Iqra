# ADR — Drive Gateway: server-held Google tokens, per-user budgets and abuse control

**Status:** accepted by the owner on 9 December 2026 (all six decisions). Not yet implemented or provisioned; the proof of concept comes first.
**Amended by:** [Gateway state store ADR](gateway-state-store-options.md) (10 December 2026): the thin ledger, copy-on-write shard writes, a 60-minute access JWT, and queue-based messages to the control plane.
**Supersedes:** the draft "Google Drive access and book transfers" ADR (token broker, Worker for book transfers in phase 2).
**Owner constraints (8 December 2026):**

- No spending before the first paying subscriber.
- Iqra must use the same architecture for 1 reader and for 10 million readers, with no forced data migration later.
- Abusive accounts must be detectable, limited and stoppable, including when nobody is watching.

## Decision

Before the first public release, every Google Drive call goes through an Iqra **Drive Gateway** on Cloudflare Workers. Google access and refresh tokens never reach a device or a browser.

- **Data plane — Cloudflare.**
  - A stateless Worker streams book bytes and sync documents between the app and Drive.
  - One SQLite-backed Durable Object per reader (the **reader ledger**) holds:
    - the encrypted refresh token and the cached access token;
    - the reader's sync revision;
    - usage counters, budgets and block state.
- **Control plane — Spring on Cloud Run with Neon.** It handles:
  - accounts, subscriptions and entitlements;
  - the admin console API and the audit log;
  - daily usage summaries.

  It stays off the per-request path. Free-tier capacity therefore depends on Cloudflare, not on Cloud Run cold starts or Neon compute.
- **One OAuth client.** A confidential **Web** client whose secret is held only as a Worker secret.
  - Web and Android both use the authorization-code flow.
  - The authorization code is exchanged by the Gateway, never by the app.
- **Scopes stay as they are:** `drive.file` and `drive.appdata`.
- **Sync data stays in `appDataFolder`; books stay in the reader's own Drive.** The reader keeps paying for their own storage. Iqra never stores book files, so storage cost does not grow with readers.

## Why the token broker cannot meet the goals

| Goal | Token broker (tokens on the device) | Drive Gateway (tokens on the server) |
|---|---|---|
| Measure each reader's Drive use | **No.** Google reports project totals per method, not per user. Calls made directly with a token are invisible to Iqra. | **Yes.** Every call passes the reader ledger, which counts requests, quota units and bytes. |
| Detect abnormal behaviour automatically | Only from token-issue counts, which say nothing about use within the hour a token lives. | From actual use: rate, units, bytes, error rate, device count and sign-in pattern. |
| Block a reader immediately | **No.** A copied access token keeps working until it expires or the revocation propagates. Google says revocation "might take some time". | **Yes.** The ledger's block flag rejects the next request. Iqra holds the only refresh token and deletes it. |
| Stop a blocked reader using project resources | **No.** A public client can mint new tokens with Iqra's client ID without the broker. | **Yes.** A token can only be minted through the Gateway's code exchange, which needs the client secret. |
| Limit multi-account abuse | Each account gets Google's full per-user quota: 325,000 units/minute, about a third of the project's 1,000,000. Three or four accounts can starve everyone. | Each account gets Iqra's much smaller budget. A project-wide governor and install- and network-level signup limits bound the total. |
| Enforce limits when nobody is watching | Only Google's coarse per-user and per-project quotas. | Budgets, automatic suspensions and kill switches run in the Gateway itself. |

**Is lowering Google's per-user quota enough?** No. It only caps each account. It does nothing against many accounts, and it does not identify or block anyone.

- Lowering a quota from its default in Cloud Console should be possible on the Standard Tier, where only increases are refused. Verify this during setup.
- It is still useful as a second fence behind the Gateway.

**What the abuse actually costs.** On Drive's **Standard Tier** abuse cannot cost money:

- Google states that Standard Tier usage "never produces a charge on a Google Cloud bill".
- Over-limit requests are throttled.

The real risk is **availability**: a few abusive accounts can use up the project's per-minute quota or the daily egress allowance, and then sync and downloads fail for every reader. The Gateway exists to protect other readers. Iqra's bill is protected separately (see the billing section).

## Request flow

```text
Sign-in (web and Android)
  app ──(1) open Google consent: web client id, code flow, PKCE, access_type=offline──▶ Google
  Google ──(2) authorization code──▶ app ──(3) code + PKCE verifier──▶ Gateway Worker
  Gateway ──(4) code + client secret──▶ Google token endpoint ──▶ access + refresh token
  Gateway ──(5) store refresh token encrypted (AES-GCM, key in a Worker secret) in the reader ledger
  Gateway ──(6) Iqra session: short-lived access JWT + rotating refresh session, bound to the install──▶ app

Sync write (batched)
  app ──POST /sync/batch (session JWT, base revision, changed documents)──▶ Worker
  Worker ──reserve(units, bytes)──▶ reader ledger: blocked? over budget? revision conflict?
  Worker ──files.update (Medium, 50 units)──▶ Drive appDataFolder
  Worker ──commit(new revision, actual units)──▶ reader ledger ──▶ app: new revision

Change check (no Drive call)
  app ──GET /sync/revision──▶ Worker ──▶ reader ledger: latest revision
  The Gateway is the only writer to appDataFolder, so the ledger always knows whether anything changed.
  The app reads from Drive only when the revision moved.

Book download
  app ──GET /books/{id} (Range)──▶ Worker ──reserve(bytes)──▶ reader ledger
  Worker ──files.get?alt=media (Light, 200 units)──▶ Drive ──stream──▶ app (no Cloudflare caching)

Book upload
  app ──resumable chunks ≤ 64 MB──▶ Worker ──stream──▶ Drive resumable session (ingress; no egress quota)

Block
  admin or automatic rule ──▶ reader ledger: blocked=true ──▶ next request: 403 "account suspended"
  ledger: delete refresh token, call oauth2.googleapis.com/revoke
```

**Notes on the flow:**

- **Change checks no longer touch Drive.** The app polls the Gateway, and the Gateway answers from the ledger. This removes the most frequent Drive call, a `files.list` at 100 units every poll.
- **The app cannot bypass the Gateway.**
  - The app never holds a Google token.
  - Google redirects codes only to Iqra's registered URIs.
  - Redeeming a code needs the client secret.
  - A user who registers their own OAuth client consumes their own Google project, not Iqra's.
- **Android.** Google's native authorization API may hand the device an access token as well as a server auth code. The proof of concept must check this.
  - If it does, Android signs in through a Custom Tab with the Web client instead. Google allows Custom Tabs; it does not allow WebViews.
  - This keeps zero tokens on devices, at the cost of a browser-style consent screen.
- **The Gateway's scope.** It handles all Drive operations, not only books: sync reads and writes, book uploads and downloads, folder setup and deletion. Partial coverage would leave a token on the device, and the guarantees above would be lost.

## Budgets and limits

Two layers, with different jobs:

- **Client-side limits** keep the honest app efficient and protect against Iqra's own bugs (retry loops, runaway sync). They are set by remote configuration, and a modified client can ignore them.
- **Gateway limits** are the security boundary. They hold against a modified client, a script or a stolen session, and they apply whether or not anyone is watching.

| Gateway limit | Proposed default (free reader / subscriber) | Purpose |
|---|---|---|
| Sync writes | 10 per minute, 120 per day | Normal writing never reaches it. Bursts are merged into one batch. |
| Revision checks | 30 per minute | Answered from the ledger; costs no Drive quota. |
| Drive quota units | 25,000 per day / 60,000 per day | Hard cap per reader, about 20 to 50 times a normal day. |
| Book download bytes | 300 MB per day and 1 GB per rolling 7 days / 1 GB per day and 5 GB per 7 days | A fair share of Drive's 1 TiB/day project egress. |
| First restore on a new device | One burst of up to 2 GB per device per 30 days | Restoring a library does not count against the daily cap. |
| Upload | 750 MB per day | Below Google's 750 GB per-user daily upload limit. |
| Devices per account | 5 active installs | Limits session sharing. |
| New accounts from one install or IPv4 /24 | 3 per 30 days, soft (logged and slowed, not refused) | Raises the cost of multi-account abuse. |

All limits come from a server-side configuration object. Per-account overrides are allowed, and every change is audited.

**Project-wide governors** protect all readers:

- A global ledger, sharded, keeps approximate per-minute unit totals and daily egress totals.
- At 70% of a Google limit it defers non-urgent work: prefetch, background restores and large uploads.
- At 90% it admits only:
  - opening the current book;
  - saving edits.
- The current book and edits still go through. Deferred requests return `503` with `Retry-After`, and the app's backoff honours it.

**Automatic protection ladder:**

1. A reader exceeds a limit: the request gets `429` with `Retry-After`. An abuse event is recorded.
2. Three limit events in an hour, or more than 3 times the median daily units: the reader is throttled to half budget for 24 hours and flagged for review.
3. A flagged reader repeats within 7 days, or exceeds 10 times the median: automatic suspension for 72 hours.
4. Permanent block: manual only, with a recorded reason.

Unblocking is manual or happens when the suspension expires.

## Google refresh tokens

- **Issue.** Google returns a refresh token the first time a user grants offline access to a client, or when the app forces a new grant with `prompt=consent`.
- **Reuse of the existing grant.** Later sign-ins on any device produce a code that yields only an access token, because the grant already exists. The Gateway keeps the single stored refresh token per reader and uses it for every device.
- **The limit.** Google allows 100 live refresh tokens per Google Account per OAuth client ID. A new one beyond that silently invalidates the oldest.
  - Under this design each reader holds one token per client, so the limit is never approached.
  - The design never sends `prompt=consent`, except to recover a refresh token that is missing.
- **Sign-out on one device** ends only that install's Iqra session. The Google grant is not revoked, because revoking it signs out every device and every Iqra client for that account.
- **"Disconnect Google Drive" and account deletion** revoke the grant and delete the stored token.
- **Other ways a refresh token dies:**
  - The reader revokes access in their Google Account settings.
  - The token goes unused for 6 months.
  - The token belongs to a consent screen still in Testing, where it expires after 7 days.
  - An administrator restricts the app.
  - The Gateway handles each case by asking that reader to reconnect.

## Billing protection on this path

- **Drive.** Iqra stays on the **Standard Tier**, with **no billing account linked to the Drive project**.
  - Google says Standard Tier usage never produces a charge, so the worst case is throttling, never a bill.
  - Scaled Tier needs a linked billing account and an approved quota increase. It is a deliberate later decision; see the scale table.
- **Cloudflare.** Iqra stays on **Workers Free** until subscription revenue covers the USD 5 monthly minimum.
  - Free-plan limits are hard. Past 100,000 Worker requests per day, Cloudflare returns error 1027 instead of billing. Durable Object free limits likewise fail rather than charge.
  - On Workers Paid, Cloudflare offers spending limits for Workers and for Durable Objects that block new invocations. Cloudflare says they are "not an exact maximum bill", so the Gateway's own budgets remain the primary control.
- **Cloud Run and Neon** are off the hot path. Their protection belongs to the cost ADR (next deliverable).

## Capacity and cost by scale

The estimates below are planning numbers to be confirmed by the proof of concept. They assume:

- DAU = 20% of MAU;
- a peak minute at 4 times the average;
- per DAU per day: 6 batched sync writes (Medium, 50 units each), 5 sync reads when another device changed data (Light, 200 units), 0.1 folder list (Plus, 100 units), 0.2 book downloads (Light, 200 units), and 15 Gateway requests.

That is about **1,350 Drive units per DAU per day**. Drive call counts per DAU are 6 Medium, 5.2 Light and 0.1 Plus.

| MAU (DAU) | Drive | Gateway (Cloudflare) | Total |
|---|---|---|---|
| 10,000 (2,000) | Standard Tier, peak about 7,500 units/min: **$0** | Free plan, about 30,000 requests/day: **$0** | **$0** |
| 33,000 (6,600) | Standard: **$0** | At the free limit of 100,000 requests/day. Move to Paid once revenue covers it. | **$0**, then $5 |
| 100,000 (20,000) | Standard, peak about 75,000 units/min: **$0** | Paid, about 9M requests/month, within the included amount: **$5** | **$5** |
| 1,000,000 (200,000) | Standard, peak about 750,000 units/min. This is near the 1,000,000 limit, so enrol in Scaled before this point for headroom. Scaled daily free allowance: Medium 1.2M of 7M, Light 1.04M of 20M: **$0** | Paid, about 90M requests/month: about **$85** | **≈ $85** |
| 5,000,000 (1,000,000) | Scaled: Medium 6M of 7M, Light 5.2M of 20M: **$0** | about **$425** | **≈ $425** |
| 10,000,000 (2,000,000) | Scaled: Medium 12M, of which 5M are billable: **≈ $1,000/day, $30,000/month** | about **$850** | **≈ $31,000** |

**What this means for the owner's two concerns:**

- **Drive request cost.**
  - Under this design Drive stays free until about 5 million MAU, because Google's daily free allowance on Scaled is large and the Gateway removes almost all listing calls.
  - Beyond that, each extra DAU costs about $0.036 a month in Medium writes.
  - At a 1% subscription rate and the planning calculator's blended price of USD 1.90 (USD 1.615 after the 15% store fee), each DAU brings about $0.08 a month. The margin stays positive as Iqra grows. See the [cost model](../cost-model-and-billing-protection.md).
  - Cutting average writes from 6 to 3 per DAU halves the cost and moves the first Drive charge to about 10 million MAU. The sync review (deliverable 3) sets that target.
- **Daily egress.**
  - The 1 TiB/day project limit cannot be raised on the Standard Tier, because Standard accepts no quota requests. Google has not said whether Scaled can raise it. Google has also not started enforcing it yet.
  - Books are downloaded once per device and kept, so normal use needs about 0.2 downloads per DAU per day.
  - At 10 MB per book, 1 TiB covers about 100,000 downloads a day, roughly 500,000 DAU.
  - The per-reader byte budgets and the project governor keep Iqra inside the limit at any size. Readers who stay within budget never notice them.

## Minimum admin console before launch

The console is hosted in this repository as a small page behind **Cloudflare Access**. Access is free for small teams and provides authentication without custom login code. It calls an admin API on the Gateway, and the control plane records every action in the audit log.

| Before launch | Phase 2 |
|---|---|
| Find a reader by email or by an id hash | Usage charts and trends |
| Today's and 7-day usage: requests, units, bytes, devices | Quota dashboards inside the console (use the Google and Cloudflare consoles until then) |
| Top consumers today | Error tracking integration |
| Abuse events and automatic actions | Bulk actions and saved filters |
| Block, unblock, or suspend until a date, with a reason | Tunable detection rules in the UI |
| Per-account limit overrides | Cohort and retention analytics |
| Kill switches and the server-side limits object | Several admins with roles |
| Audit log of every admin action | |

## Decisions (approved 9 December 2026)

1. **Adopt the Drive Gateway before launch**, replacing the token broker and the phase-2 transfer Worker.
2. **Data plane on Cloudflare Workers and Durable Objects; Spring and Neon as control plane only.**
3. **Drive project on the Standard Tier with no billing account**, until a later Scaled decision backed by revenue.
4. **Default per-reader limits** in the budgets table. The values are remote-configurable and can change later.
5. **Admin console scope** in the "Before launch" column.
6. **Android sign-in:** native authorization if the proof of concept shows no access token lands on the device, otherwise a Custom Tab.

## Proof of concept and verification (after approval)

Run it with synthetic books and dedicated test accounts only. It must show:

- **No Google token reaches a device.** Inspect storage, network traffic and logs on web and Android.
- **Blocking is immediate.** The next request after a block is rejected. A copied Iqra session stops working at its next refresh.
- **Budgets hold against a script** that ignores client limits, including when it uses several accounts.
- **Throughput and correctness:**
  - streaming a 300 MB book;
  - resuming an interrupted upload;
  - Range requests;
  - two offline devices merging edits.
- **Measured numbers:** Worker CPU, Durable Object requests and Drive units per reader-day, compared with the planning numbers above.
- **No public caching** of user files.

## Sources (read 8 December 2026)

- Google OAuth 2.0 overview, refresh-token limits and expiry: <https://developers.google.com/identity/protocols/oauth2>
- Web server flow, offline access and revocation: <https://developers.google.com/identity/protocols/oauth2/web-server>
- Native apps (public clients, PKCE): <https://developers.google.com/identity/protocols/oauth2/native-app>
- Drive API quotas, method units and 1 TiB egress: <https://developers.google.com/workspace/drive/api/guides/quotas>
- Standard and Scaled tiers: <https://developers.google.com/workspace/guides/quota-usage-tiers>
- Workspace API pricing and daily allowances: <https://developers.google.com/workspace/guides/quota-pricing>
- Workers pricing and limits: <https://developers.cloudflare.com/workers/platform/pricing/> · <https://developers.cloudflare.com/workers/platform/limits/>
- Durable Objects pricing and limits: <https://developers.cloudflare.com/durable-objects/platform/pricing/> · <https://developers.cloudflare.com/durable-objects/platform/limits/>
- Workers spending limits: <https://developers.cloudflare.com/workers/platform/spend-management/>
