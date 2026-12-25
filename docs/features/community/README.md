# Community: Reading Circles

**Status:** Coming soon (placeholder screen live; remove Leaderboard tab before launch) · **Repo:** app + backend

## Purpose and scope

Intentional reading with others, without turning Iqra into a noisy social network. Approved direction ([product strategy](../../system/product-strategy.md)):

- **Book model:** Hybrid legal BYOB (Bring Your Own Book) + 1-tap downloads from curated open/public-domain catalogs + legal source links. Never share copyrighted book files between readers' Google Drives.
- **Rollout:** Start with Private Circles plus two Iqra Official Monthly Circles (Arabic and English) from open catalogs; open user-created Public Circles gradually later.
- **Edition matching:** 3-tier alignment reusing [`match.ts`](../../../app/src/app/data/reading-imports/match.ts) (`sha256` → normalized text quote → chapter/progress fallback).
- **Reader integration:** Quiet-by-default Community Layer toggle, automatic spoiler shield (`progress <= myProgress`), chapter-checkpoint discussions, admin pinning, single calm appreciation action, single-level replies, and **Save to My Review**.
- **Backend architecture:** Hybrid — `CIRCLE_ROOM` SQLite Durable Object per circle + joined circle IDs in `READER_LEDGER` + Neon PostgreSQL (async signed outbox) for catalog discovery, `moderation_reports` in Admin V3, and `audit_log` + daily compressed snapshots to Cloudflare R2.
- **Leaderboard retired:** Replaced by personal Badges and cooperative circle milestones.

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Community tab placeholder | Live (remove Leaderboard tab before launch) | — | `community/community.page.ts` | [community.spec.ts](../../../app/e2e/community.spec.ts) |
| Reading Circles | Approved (direction) · Design pending | See [product strategy](../../system/product-strategy.md#approved-community-direction) | — | — |
| Leaderboard | Retired | See [product strategy](../../system/product-strategy.md#decision-register) (D-06) | — | — |

Design starts in Track 4 Wave B after core reader craft, design refresh, v1.0 launch, and demand validation.
