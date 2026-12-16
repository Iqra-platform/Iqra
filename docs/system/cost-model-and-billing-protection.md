# Cost model and billing protection

**11 December scenario.** The tables below price the thin-ledger baseline. At 1M MAU, 20% DAU and 62 changes per active day, budget for 372M events/month. Each additional billed row per event adds about $372/month beyond allowances. The earlier $650–750 illustration assumed roughly one incremental row per event. Journal, current record, revision updates, indexes, pruning, bootstrap reads and recovery can raise this. E8 must measure the actual schema. [Reading-change contract](../features/drive-gateway/reading-changes.md).


**Status:** reviewed by the owner on 9 December 2026. The blended $1.90 price is approved as the planning price.

**Owner setup progress (9 December 2026):**

- Step 1 done: the Drive OAuth project has no billing account.
- Step 2 done: per-user Drive quota lowered to **10,000 units per minute**, lower than the 20,000 proposed.
- Step 3: publishing status is In production; brand verification is still pending and the owner will do it later.
**Builds on:** the accepted [Drive Gateway ADR](decisions/adr-drive-gateway.md).
**Owner rule:** no spending before the first paying subscriber, and no growth stage at which more readers means a loss.

Every number below is a planning estimate derived from usage assumptions and dated official prices. Nothing is measured from production. The Gateway proof of concept replaces the assumptions with measurements.

## Short answers

- **Before the first subscriber, Iqra can run at $0 of usage.**
  - Every request-path service runs on a plan whose limits fail closed instead of billing:
    - Drive on the Standard Tier;
    - Cloudflare Workers Free;
    - Neon Free.
  - The only service that needs a card is Cloud Run, for the control plane. It is fenced so that its worst case is a few dollars (see [billing protection](#billing-protection-per-service)).
  - Fixed costs that remain: a domain (about $1 a month) and the one-time Google Play registration.
- **The earlier "$30 infrastructure + $50 operations" at 10,000 MAU was padding, not a usage calculation.**
  - That study is not in the repository, so its exact basis cannot be checked.
  - Under the approved design, the usage-derived cost at 10,000 MAU is **$0** plus the domain.
- **The earlier "$18,000 a month for Drive at 1M MAU" came from the old direct-access design.** That design polled Drive with listings and wrote on almost every edit. Under the Gateway design, Drive costs **$0 up to about 5M MAU**, and **$0 up to about 11M MAU** once average writes fall to 3 per active reader per day.
  - **Copy-on-write (10 December 2026):** each shard write now makes 2 Drive write calls (create the new file, delete the old one), so 3 shard writes per active reader are 6 Drive writes. That's the ADR's original planning figure, and Drive stays **$0 to about 5M MAU**.
- **A card with a small balance does not cap anything.**
  - Google Cloud and Cloudflare bill after use. A failed charge creates an overdue balance that is still owed.
  - On Google Cloud, a failed charge also **suspends every project linked to that billing account**.
  - Real protection comes from plans that cannot bill, and from caps built into the design.

## Assumptions

| Input | Value | Source |
|---|---|---|
| DAU / MAU | 20% | Planning assumption |
| Subscription price | **$1.90 blended per month**: Egypt $1 (55% of readers), other Arab countries $2.50 (30%), rest of world $4 (15%) | Iqra planning calculator defaults |
| Store fee | 15% on auto-renewing subscriptions (Google Play). Apple's Small Business Program is also 15%. | Google Play service fees; Apple Small Business Program |
| Conversion | 1% and 2% of MAU | Owner request |
| Per-DAU daily Drive use | 6 sync writes, 5.2 Light reads, 0.1 listing; book downloads included in the reads | Gateway ADR |
| Per-DAU Gateway requests | 15 per day | Gateway ADR |
| Not included | Marketing, salaries, income tax, VAT handled by stores | Owner request |

## Cost per service

### Google Drive API

| Item | Rule (official) | Iqra |
|---|---|---|
| Standard Tier | Free. "Never produces a charge." Limits: 1,000,000 units/minute per project, 325,000 per user per project, 1 TiB/day egress (not enforced yet). No quota increases. | **$0** up to about 250,000 DAU (≈1.25M MAU) at a 4× peak minute. |
| Scaled Tier | Needs a billing account and an approved quota increase. Billing starts 1 April 2027. Charges apply only to successful requests above a **daily allowance per billing account**: Light 20M, Medium 7M, Plus 4M, Premium 1M. | Enrol before about 1M MAU, for headroom only. |
| Overage price per 1,000 requests | Light $0.10 · Medium $0.20 · Plus $0.25 · Premium $0.50 | Writes (Medium) are the first bucket to run out. |

**Reads, writes, downloads and uploads.**

| Request type | Bucket | Quota units | Allowance per day | Price per 1,000 | Notes |
|---|---|---|---|---|---|
| Book download (`files.get?alt=media`) | Light | 200 | 20M | $0.10 | Bytes also count toward the 1 TiB/day egress. |
| Sync document read | Light | 200 | 20M | $0.10 | |
| Book upload | Medium | 50 | 7M | $0.20 | Uploads are ingress and do not use the egress quota. |
| Sync write | Medium | 50 | 7M | $0.20 | |
| Listing | Plus | 100 | 4M | $0.25 | Now rare: the Gateway's ledger answers "did anything change?" |

**Why a 10-minute flush showed $0 while extra readers still had a price.** Both statements are true. Overage is billed only above the daily allowance. Below the allowance the bill is $0. The per-reader price applies only to readers who push the day's total past it.

**Reproducing the $18,000.** The old design made about 30 listings and 30 writes per DAU per day. At 200,000 DAU:

- Plus: 6M listings against a 4M allowance, so 2M over × $0.25 per 1,000 = $500 a day.
- Medium: 6M writes, within the 7M allowance.
- Total: about **$15,000 a month**, the same order as the earlier $18,000.

The Gateway removes almost all listings, so the same readers cost $0.

**Drive cost by strategy at 10M MAU (2M DAU):**

| Strategy | Medium/day | Light/day | Plus/day | Drive per month |
|---|---:|---:|---:|---:|
| A. Old direct access (30 listings + 30 writes) | 60M | — | 60M | **≈ $740,000** |
| B. Gateway, 6 writes per DAU | 12M | 10.4M | 0.2M | **≈ $30,000** |
| C. Gateway, 3 writes per DAU (adaptive flush, see the sync review) | 6M | 10.4M | 0.2M | **$0** |
| D. Gateway write-back: edits wait in the reader ledger, one Drive write per reader per day | 2M | ≈ 6M | 0.2M | **$0 to about 35M MAU** |

**Recommendation.**

- Ship with C. The sync review (deliverable 3) sets the adaptive flush targets.
- Keep D as a remote-configurable flush cadence. Iqra can switch to it at any scale without moving anyone's data: it stays on the reader's Drive.
- Do not move readers' data to another store. At 1M readers × 1 MB of notes, a Cloudflare store would cost about $200 a month in storage alone, which Drive provides free.

**Egress.** Normal use needs about 0.2 book downloads per DAU per day. At 10 MB per book, 1 TiB covers about 100,000 downloads a day, roughly 500,000 DAU. Past that, the Gateway's per-reader byte budgets and the project governor keep Iqra inside the limit. Google does not say whether the Scaled Tier can raise it.

### Cloudflare (Gateway, web app, admin console)

| Item | Free plan | Paid plan ($5/month minimum) |
|---|---|---|
| Worker requests | 100,000/day. **Past the limit: error 1027, no charge.** | 10M/month included, then $0.30 per million |
| Worker CPU | 10 ms per request | 30M ms included, then $0.02 per million ms |
| Durable Object requests | 100,000/day, fails when exceeded | 1M included, then $0.15 per million |
| Durable Object duration | 13,000 GB-s/day | 400,000 GB-s included, then $12.50 per million GB-s (idle objects hibernate unbilled) |
| SQLite rows written | 100,000/day | 50M included, then $1.00 per million |
| Bandwidth and subrequests | Not billed | Not billed |
| Static web app (Pages/assets) | Free and unlimited | Free and unlimited |
| Spending control | Hard limits | Workers and Durable Object spending limits that block new work. Cloudflare says they are "not an exact maximum bill". |

The Free plan carries the Gateway to about **6,600 DAU (≈33,000 MAU)**. The usage queue's free 10,000 operations a day cover reports up to about 16K MAU; past that, reports wait in the ledgers with nothing lost. After that, Workers Paid costs:

Updated 10 December 2026 for the accepted thin ledger with reliability amendments ([state store ADR › revised cost](decisions/gateway-state-store-options.md#revised-cost-same-assumptions-as-above)): about 11 row writes per active reader per day.

| MAU | Requests per month | Cloudflare per month |
|---|---:|---:|
| 10,000 | 0.9M | $0 (Free) |
| 100,000 | 9M | ≈ $7 |
| 1,000,000 | 90M | ≈ $88: $34 Workers + $47 Durable Objects (requests, duration, 22M rows over the included amount, storage) + $7 queue |
| 10,000,000 | 900M | ≈ $1,290: $325 Workers + $890 Durable Objects (of which $594 row writes) + $72 queue |

These are planning numbers. The proof of concept measures requests per reader, DO active time and rows written per operation, and task E8.3 replaces this table with measured values.

### Neon (control-plane database)

Neon Free is permanent and needs no card. Per project it includes:

- 100 CU-hours per month;
- 1 GB storage;
- 5 GB egress;
- scale to zero after 5 minutes.

When a limit is reached, compute is suspended or writes fail. Neon states that "None of these limits delete your data". **No overage charge is possible.**

Iqra's control plane stores:

- accounts and entitlements;
- daily usage summaries (one row per active reader per day, pruned after 90 days);
- abuse events;
- the audit log.

Estimated storage: about 0.1 GB at 100,000 MAU and about 0.8 GB at 1M MAU. Compute stays small because the database is off the request path.

- **Move to Neon Launch near 1M MAU.** It has no minimum, charges $0.106 per CU-hour and $0.35 per GB-month, and Neon cites about $15 a month for a small database.
- Launch has spending notifications only. Cap cost per database with its autoscaling maximum.

### Cloud Run (control plane)

The Always Free tier, per billing account per month, covers:

- 2M requests;
- 180,000 vCPU-seconds;
- 360,000 GiB-seconds;
- 1 GB egress from North America.

The control plane handles:

- admin actions;
- store webhooks and subscription checks;
- the Gateway's batched usage summaries (hourly, not per request).

That is well under 2M requests a month even at 10M MAU, so the expected cost is **$0**. The pricing page could not be read on 9 December 2026. Recheck the per-unit prices before enabling billing.

### Other fixed costs

| Item | Cost | When |
|---|---|---|
| Domain at Cloudflare Registrar | At cost, about $10–15 a year | Now |
| Google Play developer registration | One-time fee (check the Play Console) | Before the Play launch |
| Apple Developer Program | Annual fee (check developer.apple.com/programs) | Only with an iOS or macOS release |
| Email, error tracking, analytics | Free tiers (Cloudflare Email Routing, Sentry developer plan) | Optional |
| Web payments | Paddle 5% + $0.50 as merchant of record; Stripe 2.9% + $0.30, plus VAT handling | Only if Iqra sells outside the stores. At $1.90 a month, the fixed fee costs about 30%, so offer the web price annually. |

## Revenue and margin

These figures are before marketing, salaries and income tax. Infrastructure costs come from the sections above, at the same rounding.

| MAU | Conversion | Subscribers | Gross | Store fees (15%) | Net revenue | Infrastructure | Profit before marketing, salaries and tax |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10,000 | 1% | 100 | $190 | $29 | $162 | $1 | **$161** |
| 10,000 | 2% | 200 | $380 | $57 | $323 | $1 | **$322** |
| 100,000 | 1% | 1,000 | $1,900 | $285 | $1,615 | $8 | **$1,607** |
| 100,000 | 2% | 2,000 | $3,800 | $570 | $3,230 | $8 | **$3,222** |
| 1,000,000 | 1% | 10,000 | $19,000 | $2,850 | $16,150 | ≈ $110 | **≈ $16,040** |
| 1,000,000 | 2% | 20,000 | $38,000 | $5,700 | $32,300 | ≈ $110 | **≈ $32,190** |

- Infrastructure at 1M MAU is about $110: Cloudflare $88, Neon Launch with analytics about $20, domain $1. Drive and Cloud Run are $0.
- Margin per DAU stays positive at every scale. Each DAU brings about $0.08 a month at 1% conversion, against a worst-case Drive cost of $0.036 a month beyond the allowance (strategy B) and $0 under strategies C and D.
- Infrastructure stays under 1% of net revenue from 10,000 MAU upwards.
- **Marketing is not in these figures.** The proposed marketing budget goes in the marketing plan (deliverable 5), as the owner asked.

## Billing protection per service

| Service | Hard spending limit? | What Iqra uses | Worst case |
|---|---|---|---|
| Drive API | **Yes in effect.** The Standard Tier cannot bill. | Drive's OAuth project stays on Standard, with **no billing account linked**. | Throttling, never a bill. |
| Cloudflare Free | **Yes.** Limits return errors instead of charges. | Free until revenue covers $5 a month. | Error 1027 for the rest of the UTC day. The Gateway's project governor sheds non-urgent work before that. |
| Cloudflare Paid | Spending limits block new invocations, but are "not an exact maximum bill". | Workers and Durable Object spending limits at about 2× the expected monthly cost, plus email alerts and the Gateway's own budgets. | Small overshoot beyond the limit while blocking takes effect. |
| Neon Free | **Yes.** There is no card, and compute suspends at the limit. | Free until about 1M MAU. | Control plane unavailable until the next month. The reading app keeps working. |
| Neon Launch | No. Notifications only. | Autoscaling maximum of 1 CU. | CU-hours × $0.106; at 1 CU always on, about $78 a month. Prevented by scale-to-zero and the low maximum. |
| Cloud Run | **No.** Budgets only alert, and max instances "can be exceeded for a brief period". | Five fences, listed below the table. | **A few dollars**, see below. |

**The five fences around Cloud Run:**

1. **A separate Google Cloud project with its own billing account.** A suspension then stops only the control plane, never the Drive project.
2. **IAM-only invocation.** Only the Gateway's service identity and the admin console can call it, so a public flood never reaches the container. *Verify during setup whether Cloud Run bills requests that IAM rejects.*
3. **Request-based billing and small sizes:**
   - max instances 1;
   - concurrency 80;
   - min instances 0;
   - 1 vCPU and 512 MiB;
   - a 30-second timeout.
4. **The Gateway is its only caller.** The Gateway runs on Workers Free, which cannot exceed 100,000 requests a day. That bounds Cloud Run to about 3M requests a month even under a bug. The excess over the free tier would be about 1M requests, roughly $0.40 at the usual request price, plus small CPU time.
5. **A budget of $5** with alerts at 20%, 50% and 100%, and Google's **automatic billing-disable function** at 100%.
   - It unlinks billing from the control-plane project only.
   - Google warns resources "might be irretrievably deleted". Keep the service definition in Git so it can be redeployed. Neon holds the data, not Cloud Run.
   - Budget data arrives with a delay of hours, which is why fences 1–4 exist.

**What Iqra cannot fully prevent:** Google bills after use. The fences make the worst case small rather than zero:

- the five fences together give a few dollars;
- the case where no other fence holds and the disable function fires hours late gives under about $10.

### A card with a $10 balance

- **Google Cloud.** Postpay billing charges after use, and prepaid cards are not accepted. If the charge fails, the billing account is suspended and **every project linked to it stops**. The unpaid balance remains due under the billing terms. Debit cards that need two-factor confirmation for each payment, common in Egypt, are rejected for automatic payment, so check which card works using Google's payments options tool.
- **Cloudflare.** Failed renewals are retried five times over five days. After that the account carries an **overdue balance** that blocks new purchases until it is paid.
- **Conclusion.** A low-balance card limits nothing and risks suspension plus debt. Use a normal card, and rely on the fences and on plans that cannot bill.

## Changes by stage

| Stage | Drive | Cloudflare | Neon | Cloud Run | Action |
|---|---|---|---|---|---|
| Launch to about 33K MAU | Standard, no billing | Free | Free | Free tier with the 5 fences | None |
| First revenue above $5/month, before 33K MAU | Standard | **Paid**, with spending limits | Free | Same | Upgrade Cloudflare |
| About 1M MAU | **Scaled** for headroom (allowances keep it $0). Use its own billing account with a budget and automatic disable. | Paid | **Launch** | Same | Request a Drive quota increase; move Neon to Launch |
| 10M MAU and beyond | Scaled, 3 writes per DAU or daily write-back | Paid | Launch or Scale | Same | Tune sync targets from measurements |

## Setup steps for the owner

**Do not change any external account until the matching step is approved and scheduled.** Steps marked **Now** protect the current development build. The rest wait for the Gateway work.

| # | When | Where | Setting and value | Why | Billing? | Risk | How to verify |
|---|---|---|---|---|---|---|---|
| 1 | Now | [Google Cloud billing projects](https://console.cloud.google.com/billing/projects) | The project that owns Iqra's Drive OAuth client shows **"Billing is disabled"**. If a billing account is linked, unlink it. | Keeps Drive on the Standard Tier, which cannot bill. | No | Unlinking stops paid services in that project. Check none are needed. | The project's billing page says no billing account. |
| 2 | Now | Cloud Console › APIs & Services › Google Drive API › **Quotas & System Limits** | Lower "Queries per minute per user" to about **20,000 units** (owner set **10,000**). | A second fence behind the Gateway; limits damage from a leaked development token today. | No | Too low throttles a heavy honest user. 20,000 is about 15× a normal day's peak minute. | The quota row shows your override value. |
| 3 | Now | [Google Auth Platform › Audience](https://console.cloud.google.com/auth/audience) | Publishing status **In production**. Keep only `drive.file` and `drive.appdata`. | Testing status kills refresh tokens after 7 days. | No | Production may need brand verification. These two scopes are expected to be non-sensitive; confirm on the Data access page. | Status shows "In production"; Data access lists only the two scopes. |
| 4 | Gateway work | Google Auth Platform › **Clients** | Create one **Web application** client. Redirect URI: the Gateway's callback. Store the secret only as a Cloudflare Worker secret. | Server-held tokens, as approved. | No | The secret in Git or chat would defeat the design. Paste it only into Cloudflare. | The `wrangler secret list` command shows the name; the value is never printed. |
| 5 | Gateway work | [Cloudflare dashboard](https://dash.cloudflare.com/) › Workers & Pages | Stay on the **Free** plan. | Hard limits, $0. | No | None | The plan page shows Free. |
| 6 | First revenue | Cloudflare › Workers › Plans; then Billing › spending limits | Workers Paid. Spending limits: Workers **$10**, Durable Objects **$10**. Email alert at $5. | Caps the paid plan near the expected cost. | Yes, $5 a month | Hitting a limit stops the Gateway, so raise it from measurements. | The spending-limit pages show the values. |
| 7 | Gateway work | Cloudflare Zero Trust › Access › Applications | Protect the admin console hostname. Policy: allow only the owner's email, sign-in with a one-time PIN or Google. | Login for the admin console without custom code. | No (free plan) | A policy mistake could expose admin. Test from a private window. | A private window shows the Access login page. |
| 8 | Backend work | [Neon console](https://console.neon.tech/) | New project on the **Free** plan, region close to Cloud Run. Do not add a card. | The plan cannot bill. | No | None | The plan shows Free and the billing page shows no payment method. |
| 9 | Backend work | Cloud Console › new project, for example `iqra-control`, linked to a **new, separate billing account** | Never link this billing account to the Drive project. | Isolates suspension and spend. | Yes (card) | A billing account that can charge. Fenced by steps 10–12. | The Drive project still shows no billing. |
| 10 | Backend work | [Cloud Run](https://console.cloud.google.com/run) › service › Edit | Authentication: **require authentication**. Max instances **1**, min **0**, concurrency **80**, CPU allocated **only during requests**, 1 vCPU, 512 MiB, timeout **30 s**. | Fences 2 and 3. | Yes, within the free tier | None | The service details show the values; an unauthenticated `curl` gets 403. |
| 11 | Backend work | [Billing › Budgets & alerts](https://console.cloud.google.com/billing/budgets) | Budget **$5** for the control-plane project. Alerts at 20%, 50% and 100%. Connect a Pub/Sub topic. | Early warning. | No | None | The budget list shows it; a test message arrives on the topic. |
| 12 | Backend work | Deploy Google's "disable billing with notifications" function on that topic, first with simulation on. | Unlinks billing at 100%. | Automatic stop. | Free tier | Shuts down the control plane and can delete resources. Keep everything redeployable from Git. | Simulation logs the intended action; then switch simulation off. |
| 13 | About 1M MAU | Drive project › link a dedicated billing account › enrol in **Scaled Tier** › request a quota increase | Budget plus automatic disable on that billing account too. | Headroom; the daily allowances keep the bill at $0. | Yes | A suspended card stops Drive for everyone. Keep a backup payment method. | The tier page shows Scaled and the quota shows the approved value. |

## Sources (read 8–9 December 2026)

- Drive quotas, tiers and pricing: <https://developers.google.com/workspace/drive/api/guides/quotas> · <https://developers.google.com/workspace/guides/quota-usage-tiers> · <https://developers.google.com/workspace/guides/quota-pricing>
- Cloud Run free tier: <https://docs.cloud.google.com/free/docs/free-cloud-features> · max instances: <https://docs.cloud.google.com/run/docs/configuring/max-instances> · concurrency: <https://docs.cloud.google.com/run/docs/about-concurrency>
- Budgets, Pub/Sub notifications and automatic disabling: <https://docs.cloud.google.com/billing/docs/how-to/budgets> · <https://docs.cloud.google.com/billing/docs/how-to/notify> · <https://docs.cloud.google.com/billing/docs/how-to/disable-billing-with-notifications>
- Google Cloud payment methods and suspension: <https://docs.cloud.google.com/billing/docs/how-to/payment-methods>
- Cloudflare pricing, limits and spending limits: <https://developers.cloudflare.com/workers/platform/pricing/> · <https://developers.cloudflare.com/workers/platform/limits/> · <https://developers.cloudflare.com/workers/platform/spend-management/> · <https://developers.cloudflare.com/durable-objects/platform/pricing/>
- Cloudflare overdue balances: <https://developers.cloudflare.com/billing/manage/pay-invoices-overdue-balances/>
- Neon plans and limits: <https://neon.com/pricing> · <https://neon.com/docs/introduction/plans>
- Google Play service fees: <https://support.google.com/googleplay/android-developer/answer/112622> · Apple Small Business Program: <https://developer.apple.com/app-store/small-business-program/>
- Paddle and Stripe pricing: <https://www.paddle.com/pricing> · <https://stripe.com/pricing>
