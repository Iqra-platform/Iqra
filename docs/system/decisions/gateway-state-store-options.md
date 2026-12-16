# ADR — Gateway state store: Durable Objects vs PostgreSQL vs PostgreSQL + Redis

**Status:** Accepted: Hybrid A (thin Durable Object ledger + PostgreSQL) by the owner on 10 December 2026, with the [reliability amendments](#decision) below. It amends the storage details of the [Drive Gateway ADR](adr-drive-gateway.md). · **Date:** 10 December 2026

## Question

Where should the Gateway keep each reader's hot state: sessions, shard revisions, usage budgets and protection state? The three options are:

1. **Worker + PostgreSQL** (Neon through Hyperdrive), with the database on every request.
2. **Worker + PostgreSQL + Redis** (Upstash): Redis holds counters and short windows, Postgres holds durable state.
3. **Worker + Durable Objects + PostgreSQL** (the current design): one SQLite Durable Object per reader, with Postgres as the control plane off the request path.

## Short answer

- **Cost does not decide this.** Once writes are coalesced (see [Write amplification](#write-amplification)), all three options cost about $0.001 per reader per month at 1M MAU and under $0.0001 at 10M MAU, against plan revenue measured in dollars.
- **The owner's concern is valid.** The [reader ledger](../../features/drive-gateway/reader-ledger.md), as written, updates 4 usage rows plus reserve, commit, minute-row inserts and deletes, and alarms. That is about 7 row writes per request. At 10M MAU it would cost about **$6,500 a month in row writes alone**.
  - The [cost model](../cost-model-and-billing-protection.md) assumed batched counters. The ledger page never specified them.
  - The [optimised ledger](#write-amplification) cuts this to about 0.45 writes per request, or **$350 a month at 10M MAU**.
- **Durable Objects win below about 300K MAU, on latency, and on isolation:**
  - $0 on the free plan;
  - state next to the reader, so a sync check needs no cross-region round trip;
  - one reader's requests serialised without locks;
  - no database to size.
- **PostgreSQL wins at 1M MAU and above, and on reporting and portability:**
  - about 30–40% cheaper at 10M;
  - SQL across all readers;
  - one migration and one backup;
  - no Cloudflare-specific storage API.
- **Redis adds a vendor and a second consistency domain.** At our throughput (under 1,500 requests per second at 10M MAU) it isn't needed.
- **Recommendation:** keep Durable Objects, but adopt the **thin ledger** below. If the owner prefers portability and SQL reporting over the $0 floor and edge latency, Option 1 is a sound alternative. Option 2 is not recommended.

## Prices used

Official pages, read on 10 December 2026:

| Service | Price | Source, page date |
| --- | --- | --- |
| Workers Paid | $5 a month minimum. 10M requests included, then $0.30 per million. 30M CPU-ms included, then $0.02 per million CPU-ms. Subrequests and bandwidth are not billed | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), 8 Dec 2026 |
| Workers Free | 100,000 requests a day, 10 ms CPU per request | same |
| Durable Object requests | 1M a month included, then $0.15 per million. Includes RPC sessions, HTTP requests and alarm invocations | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), 13 Nov 2026 |
| Durable Object duration | 400,000 GB-s included, then $12.50 per million GB-s. Billed at 128 MB while active; not billed while idle and able to hibernate | same |
| DO SQLite rows written | 50M a month included, then **$1.00 per million**. `setAlarm()` is 1 row; deletes count as writes; each index on a written column adds 1 row (the D1 rule, which the DO page says matches) | same; [D1 rules](https://developers.cloudflare.com/workers/platform/pricing/) |
| DO SQLite rows read | 25B a month included, then $0.001 per million | same |
| DO SQLite storage | 5 GB-month included, then $0.20 per GB-month. An empty database is about 12 KB | same |
| DO limits | About 1,000 requests a second per object (soft); 10 GB per object | [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/), 13 Nov 2026 |
| Workers Rate Limiting binding | Approximate, counted separately in each Cloudflare location, eventually consistent; periods of 10 or 60 s. No price stated on the page | [Rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), 12 Nov 2026 |
| Hyperdrive | No charge on Workers Paid; 100,000 queries a day on Free. Up to about 1,500 origin connections | [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/), [limits](https://developers.cloudflare.com/hyperdrive/platform/limits/) |
| Neon | Free: 100 CU-hours a month, scales to zero after 5 min. Launch: $0.106 per CU-hour, 7-day restore. Scale: $0.222 per CU-hour, 30-day restore. Storage $0.35 per GB-month; restore history $0.20 per GB-month. 1 CU ≈ 4 GB RAM (about 1 vCPU); minimum 0.25 CU. Pooling up to 10,000 connections. Read replicas billed as computes | [Neon pricing](https://neon.com/pricing), 8 Dec 2026 |
| Upstash Redis | Pay as you go: $0.20 per 100K commands. Fixed plans: 250 MB $10, 1 GB $20, 5 GB $100, each up to 10,000 commands a second. The Prod Pack (SLA, multi-zone) adds $200 a month per database | [Upstash pricing](https://upstash.com/pricing/redis) |

Cloud SQL could not be read, so it isn't compared. DO SQLite storage billing was announced for January 2026 and is assumed to be live.

## Assumptions

| Item | Value | Why |
| --- | --- | --- |
| DAU / MAU | 20% | [Cost model](../cost-model-and-billing-protection.md) |
| Gateway requests per DAU per day | 15: 8 sync checks (mostly `304`), 3 shard writes, 1 book transfer, 1.5 token refreshes, 1.5 other (`/me`, config) | Cost model and [sync policy](../../features/sync/sync-policy.md) |
| Requests per month `R` | `R = MAU × 0.2 × 15 × 30 = 90 × MAU` | |
| Peak | 4× the average rate | Cost model |
| Worker CPU | 3 ms per request on average | Merges run on the device (G1); downloads are streamed |
| DO calls per Gateway request | 1.27: shard writes and transfers make 2 calls (reserve or lease, then commit); everything else makes 1 | |
| DO active time | 30 ms per call (0.125 GB × 0.03 s = 0.00375 GB-s) | Local SQLite; Google token refresh is rare |
| DO storage | 16 KB per reader, for 2 × MAU readers ever created | 12 KB empty database plus about 4 KB of rows |
| Governor | About 10M DO calls and 0.7M row writes a month at 1M MAU and above | Reports every 60 s, or every 10 s at `defer` and above |
| Postgres capacity | 1,000 simple statements per second per CU, sized at 1.5 × the average, minimum 0.25 CU | Planning figure. A real range is 500–3,000, to be measured in the PoC |
| Postgres statements | 2 per request, 0.45 of them writes. Short burst windows use the Rate Limiting binding | Same coalescing as the thin ledger |
| WAL per write | 400 bytes, for restore history | |

## Load

| MAU | Requests a month | Average requests/s | Peak requests/s | Postgres statements/s at peak (Option 1) | DO row writes/s, average (Option 3, thin) |
| --- | --- | --- | --- | --- | --- |
| 10K | 0.9M | 0.35 | 1.4 | 3 | 0.15 |
| 100K | 9M | 3.5 | 14 | 28 | 1.5 |
| 1M | 90M | 35 | 139 | 280 | 15 |
| 10M | 900M | 347 | 1,389 | 2,800 (about 630 writes) | 154, spread across 2M active objects |

## Cost per month

Formulas:

- **Workers** = $5 + max(0, R − 10M) × $0.30/M + max(0, 3R − 30M) × $0.02/M CPU-ms
- **DO requests** = max(0, 1.27R + governor − 1M) × $0.15/M
- **DO duration** = max(0, calls × 0.00375 − 400K) × $12.50/M
- **DO writes** = max(0, MAU × writes per MAU per month − 50M) × $1/M
- **DO storage** = max(0, 2 × MAU × 16 KB − 5 GB) × $0.20
- **Neon** = CU × 730 h × CU-hour price + storage + restore history (+ one 1 CU read replica at 10M)

| MAU | Option 1: Worker + Postgres | Option 2: + Redis | Option 3: thin DO ledger + Postgres control plane | Option 3 as the ledger page is written today |
| --- | --- | --- | --- | --- |
| 10K | **$24**. Neon must stay on (0.25 CU ≈ $19); Neon Free's 100 CU-hours would run out and stop the Gateway | $27 (Redis pay as you go ≈ $3) | **$0** (Workers Free; Neon Free for the control plane) | $0 |
| 100K | $25 | $35 (Redis Fixed $10) | **$7** ($5 + $1.7 DO requests) | $23 |
| 1M | **$55** ($34 Workers + $21 Neon) | $65 | $74 ($34 Workers + $25 DO + about $15 control plane) | $685 |
| 10M | **$695** ($325 Workers + $370 Neon Scale with a replica) | $915 (+ Redis 1 GB with the Prod Pack, $220) | $1,000 ($325 + $636 DO + about $40 control plane) | **$7,200** |

Breakdown of Option 3 (thin) at 10M:

| Item | Cost |
| --- | --- |
| DO requests | $173 |
| Duration | $49 |
| Row writes | $351 |
| Storage | $63; about $35 if idle readers' objects are cleared after 180 days |

Postgres sensitivity: at 300 statements per second per CU instead of 1,000, Option 1 at 10M rises to about $1,100. That's level with Option 3.

### Cost per Gateway request (thin DO ledger, prices above the included amounts)

| Request | Worker request | Worker CPU | DO calls | DO duration | Row writes | Total per million | Per request |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Sync check (`304`) | $0.30 | $0.02 (1 ms) | $0.15 | $0.05 | 0 → $0 | **$0.52** | $0.0000005 |
| Shard write | $0.30 | $0.10 (5 ms) | $0.30 (lease + commit) | $0.09 | 1 → $1.00 | **$1.79** | $0.0000018 |
| Book download or upload | $0.30 | $0.10 | $0.30 | $0.09 | 1 → $1.00 | **$1.79** | $0.0000018 |
| Token refresh | $0.30 | $0.04 | $0.15 | $0.05 | 1 → $1.00 | **$1.54** | $0.0000015 |
| Other (`/me`, config) | $0.30 | $0.04 | $0.15 | $0.05 | 0 | **$0.54** | $0.0000005 |
| **Blended (the mix above)** | | | | | | **≈ $1.00** | $0.000001 |
| Blended, ledger as written today (≈ 7.3 writes) | | | | | | **≈ $7.80** | $0.0000078 |

Google Drive calls cost $0 inside the Standard Tier quota ([cost model](../cost-model-and-billing-protection.md)). Bandwidth through Workers is not billed.

## Write amplification

### Where the writes come from today

Counted from the [ledger page](../../features/drive-gateway/reader-ledger.md) as written:

| Request | Row writes |
| --- | --- |
| Sync check | 4 usage rows (minute, day, week, month) |
| Shard write | lease 1 + reserve 4 + commit 4 + shard 1 + `meta.revision` 1 = 11 |
| Transfer | reserve 4 + commit 4 = 8 |
| Refresh | session 1 + usage 4 = 5 |

Hidden extras:

- each new minute row writes 2 rows, because the text primary key is an index;
- each old minute row is deleted again later (deletes count as writes);
- `setAlarm()` adds 1 row.

The total is about **110 row writes per active reader per day**, or **660 per MAU per month**.

### The thin ledger: about 6.7 writes per active reader per day (40 per MAU per month)

| # | Change | Effect | Effect on limit accuracy |
| --- | --- | --- | --- |
| 1 | **One `budget` row** with every window as columns (`min_key, min_units, day_key, day_units, day_bytes, week_*, month_*`). A new window resets its columns in the same update | 4 rows → 1 | None |
| 2 | **Minute windows and request counts in memory.** A Durable Object runs one request at a time, so an in-memory counter is atomic | Sync checks and `/me`: 0 writes | A minute counter is lost only if the object is evicted, which happens only after it has been idle. At worst, one extra minute's burst, once |
| 3 | **Reserve in memory, commit once.** The reservation is held in memory; the commit writes the real units and bytes in the same statement as the operation's own state change | 8 → 1 | A crash between reserve and commit loses one operation's estimate. That is bounded and costs no Drive quota |
| 4 | **Durable counting only for Drive-costing work** (writes, downloads, uploads, restores). Daily check counts are flushed at most once a minute, inside the next write that happens anyway | Writes ≈ Drive operations | Drive budgets stay exact, because they are written with the operation |
| 5 | **No `meta.revision` row.** `GET /sync/state` computes it as `SUM(rev)` over the shard rows (reads cost $0.001 per million) | Shard write 2 → 1 | None |
| 6 | **The 30-second lease in memory.** Compare-and-swap on `rev` stays durable | −1 per shard write | If the object restarts mid-write, the lease is dropped and the `rev` check still rejects a stale writer |
| 7 | **`WITHOUT ROWID` tables, no secondary indexes on hot tables.** This avoids the extra index row on inserts | −1 per insert | None |
| 8 | **No alarm per request.** Pruning happens lazily on the next request. An alarm is set only while the outbox has rows, and once a month to send monthly usage | Alarms ≈ 0 for most readers | None |
| 9 | **60-minute access token.** Every Gateway request already reaches the reader's ledger, which knows the reader's state, so revocation stays immediate even with a longer token | Refreshes 1.5 → about 1 a day | None |
| 10 | **Cold data moves to Postgres through the outbox:** events, override history, monthly totals. The ledger keeps only hot state | Fewer rows and smaller objects | None |
| 11 | **Governor in Worker memory.** Reports go every 60 s (every 10 s at `defer` and above); per-minute counters stay in the governor's memory; daily totals are written once a minute | About 0.7M writes a month in total | Same lag as today, ≤ 60 s at normal level, where it doesn't matter |

Per active reader per day:

| Source | Writes |
| --- | --- |
| Shard writes | 3 |
| Transfer | 1 |
| Refresh | 1.5 |
| Usage flush | 1 |
| Events and monthly | 0.2 |
| **Total** | **≈ 6.7**, or 0.45 per request |

The remaining writes are mostly real state changes: a shard commit or a token rotation. Only syncing less often removes them, and that's the sync policy's job.

## Comparison

| Area | 1. Worker + Postgres | 2. + Redis | 3. Durable Objects + Postgres |
| --- | --- | --- | --- |
| **Latency** | Every request crosses to the database region. From Cairo or Riyadh to Frankfurt that adds about 50–80 ms per round trip, and 1–3 trips per request. Hyperdrive pools connections but does not cache writes | Counters in Redis add another single-region trip, unless replicated (writes still go to the primary) | The object lives near where the reader first connected; state is local SQLite, about 1–10 ms plus the Worker → object hop. A sync check needs no cross-region trip |
| **Concurrency** | Row locks on hot rows; atomic `UPDATE … RETURNING` | Atomic `INCR` or Lua scripts | One request at a time per reader, by design. Each reader is independent; about 1,000 requests/s per object, which one reader never reaches |
| **Rate limiting and abuse** | Exact, with atomic SQL. Short bursts can use the Rate Limiting binding (approximate, per location) | Exact and fast for windows; Redis holds limits that are not durable | Exact per reader, in memory and SQLite; global limits through the governor shards |
| **Connections** | Hyperdrive up to about 1,500 origin connections; Neon pooling up to 10,000. Adequate | Plus Redis over HTTP (no pool needed) | None. No database connections on the request path |
| **Throughput ceiling** | A single primary. About 2,800 statements/s at 10M MAU fits 2–4 CU. Write limits on one primary arrive at roughly 5–10K writes/s: past about 50M MAU at this mix, or earlier if every request writes | Postgres load drops; Redis Fixed plans cap at 10,000 commands/s, which is reached at about 35–50M MAU | Grows with the number of readers; no shared ceiling except the governor (16 shards × about 1,000/s) |
| **Availability** | A database or region outage stops every reader's sync and transfers. Neon compute restarts in seconds; a region outage is total | Two stores that can fail | A failure affects the readers on one machine; a Cloudflare-wide incident affects everyone in every option. A control-plane outage never blocks readers |
| **Cost floor** | About $19 a month from day one: the database must stay on, and Neon Free's 100 CU-hours would run out and stop the Gateway. Conflicts with "no spending before the first subscriber" | About $22 | **$0** until about 33K MAU |
| **Cost at 10M MAU** | **Lowest**, about $700 | About $900 | About $1,000 (thin ledger) |
| **Schema migrations** | One central migration (Flyway). Large tables need online techniques | Same; Redis has no schema | Each object migrates itself on first access (`PRAGMA user_version`). No downtime, but old versions remain in idle objects, so migration code stays until they are gone. No one-shot backfill across readers |
| **Backup and recovery** | Neon point-in-time restore (7 days on Launch, 30 on Scale), snapshots, `pg_dump`. One restore covers everyone | Redis is cache-like; rebuildable | SQLite-backed objects support point-in-time recovery per object (30 days, per Cloudflare docs; verify in the PoC). No account-wide snapshot. The ledger can be rebuilt: Drive and the devices hold the reading data, and a lost ledger means signing in again plus one Drive listing |
| **Reporting and observability** | Plain SQL across all readers | SQL for durable data; Redis for live counters | No query across readers. Reports come from the outbox into Postgres (`usage_*_totals`, `abuse_cases`) and from Workers logs. Admin views per reader use an internal API |
| **Development and maintenance** | Most familiar: one store, standard tools, local Postgres | Highest: two stores, keeping them consistent, two failure modes | A new model (RPC, alarms, input gates). Good local tests with Wrangler and Vitest. Less infrastructure to run |
| **Vendor lock-in** | Low: any Postgres | Low to medium | High for the ledger API. The data is small and rebuildable, and the logic ports to Option 1 with atomic SQL in about 1–2 weeks |

## Answers to the owner's questions

1. **Why isn't a central PostgreSQL enough?** On throughput, it is enough up to 10M MAU. The reasons for Durable Objects are elsewhere:
   - the $0 floor;
   - edge latency on every sync check;
   - per-reader serialisation without locks;
   - failure isolation;
   - no capacity planning (the same design at 1 reader and 10M).

   Central Postgres has to be on from day one and sized as the app grows.
2. **When do real bottlenecks appear?**
   - Postgres: latency first (from day one, about 50–200 ms per request for distant readers). Then autovacuum and WAL pressure, if every request writes a counter, around 1M–5M MAU. Then single-primary writes, around 5–10K writes/s (≈ 50M MAU at this mix).
   - Durable Objects: none at these scales. One reader is far below 1,000 requests/s, and the governor is sharded.
   - Redis Fixed plans: 10,000 commands/s.
3. **Can atomic SQL give the same protection?** Yes. Compare-and-swap (`UPDATE shards SET rev = rev + 1 … WHERE rev = $base`), token rotation (`UPDATE sessions SET hash = $new … WHERE hash = $old`) and budgets (`UPDATE budget SET used = used + $n WHERE … AND used + $n <= $limit RETURNING used`) are all atomic and exact. The difference is latency and load, not correctness.
4. **Can batching reduce writes without hurting accuracy?** Yes: see [the thin ledger](#the-thin-ledger-about-67-writes-per-active-reader-per-day-40-per-mau-per-month).
   - Drive-costing budgets stay exact, because they are written in the same statement as the operation.
   - Only minute bursts and check counts become memory-first, with a bounded loss of at most one minute's burst after an eviction.
5. **Is there a simpler, cheaper hybrid?**
   - **Hybrid A (recommended):** thin DO ledger (hot state only: `budget`, `sessions`, `shards`, `outbox`) plus Postgres for everything cold and for reporting. It keeps the $0 floor and the latency, and the ledger has 4 small tables.
   - **Hybrid B:** Option 1 with the Rate Limiting binding for bursts. It's the cheapest at 1M+ and the simplest to report on, but costs about $20 a month from day one and puts a region round trip on every request.

## Decision

**Chosen: Hybrid A**, a thin Durable Object ledger for hot per-reader state, with PostgreSQL for everything cold, reporting and analytics. The owner set two more requirements:

- accuracy of financial limits, security and data integrity come before row writes;
- the Gateway stays portable to PostgreSQL-only or PostgreSQL + Redis.

### Reliability amendments to the thin ledger

| # (above) | Original proposal | Amended rule | Extra writes |
| --- | --- | --- | --- |
| 2 | Minute windows and request counts in memory | Only requests that cost no Drive quota (checks, `/me`) are counted in memory. Every Drive-costing operation, including its per-minute window, is counted durably | 0: same row update |
| 3 | Reserve in memory, commit once | **Durable reserve before the Drive call.** An adjusting commit only if less was used. A crash can only over-count | +1 per Drive-costing operation |
| 6 | Lease in memory | The lease stays in memory, but integrity no longer depends on it: **copy-on-write shard files + compare-and-swap on `rev`**. A slow or dead writer cannot overwrite a committed shard ([write protocol](../../features/drive-gateway/sync-api.md#write-protocol)) | 0 ledger writes; +1 Drive delete per shard write |
| 8 | Alarms only for outbox and month end | **One alarm always pending while there is work** (outbox, unreported day, expiries, idle grant), so reports and messages are delivered even if the reader never returns | +2 per active day |
| 9 | 60-minute access token | Kept. Revocation stays immediate because every request checks the session in the ledger | — |
| 10 | Cold data to Postgres | Kept. Monthly totals are built in Postgres from daily reports; the ledger keeps 40 days | — |
| 11 | Governor in memory | The governor **persists its totals every 5 s**, and a restarted shard answers `defer` until its minute ends | +8M writes a month in total |

### Revised cost (same assumptions as above)

About **11 writes per active reader per day** (64 per MAU per month), up from 6.7.

| MAU | Cloudflare (Workers + DO + Queue) | Control plane | Total per month |
| --- | --- | --- | --- |
| 10K | $0 (Workers Free) | $0 (Neon Free) | **$0** |
| 100K | ≈ $7 | $0 | **≈ $7** |
| 1M | ≈ $88 ($34 Workers + $47 DO + $7 Queue) | ≈ $20 | **≈ $110** |
| 10M | ≈ $1,290 ($325 Workers + $890 DO + $72 Queue) | ≈ $70 (Neon with analytics, Cloud Run) | **≈ $1,360**, about $0.00014 per MAU |

At 10M MAU, the DO part breaks down as $173 requests, $49 duration, $594 row writes ((640M + 8M − 50M) × $1/M) and $63 storage. The proof of concept replaces these planning figures with measurements and updates the [cost model](../cost-model-and-billing-protection.md) (task E8.3).

### Portability

The rules live behind a [state store contract](../../features/drive-gateway/state-store-contract.md): ports, versioned commands and messages, a shared contract test suite, and a versioned export format. Only the Durable Object adapter is built now.

### Rejected

- **Option 1 / Hybrid B** (Postgres on the request path): spend from day one and a cross-region round trip per request. It remains the documented fallback, reachable through the contract.
- **Option 2** (+ Redis): a second consistency domain and vendor without a throughput need.
