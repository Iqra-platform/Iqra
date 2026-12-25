# Iqra knowledge base

One place for how Iqra works: product scope, architecture, data model, APIs, flows, edge cases and acceptance scenarios. Every feature, branch and working session reads and updates the same pages, so decisions made in one place are known everywhere. The backend repository ([iqra-backend](https://github.com/Iqra-platform/iqra-backend)) has no design of its own; it links here.

**New here?** Read [how this knowledge base works](kb-guide.md), then the [system overview](system/README.md), then the mega feature you are working on.

## Map

| Area | Start here | What it covers |
| --- | --- | --- |
| **System** | [system/](system/README.md) | Architecture, [product strategy and roadmap](system/product-strategy.md), the whole data model, environments, security, costs, decisions (ADRs) |
| **Features** | [features/](features/README.md) | Mega features, each split into sub-features with data, APIs, flows, edge cases and scenarios |
| **Runbooks** | below | How to deploy, release, configure and operate |
| **Design language** | [design/](design/voice-and-tone.md) | Voice and tone, palette, mockups |
| **Work in progress** | [work-in-progress/](work-in-progress/README.md) | Task handoff folders for work that is not finished |

### Mega features

| Mega feature | Status | Kind |
| --- | --- | --- |
| [Accounts and sessions](features/accounts/README.md) | Live (direct Drive tokens); Gateway Dev sessions live on Dev | App + backend |
| [Library](features/library/README.md) | Live | App |
| [Reading](features/reading/README.md) | Live | App |
| [Notes](features/notes/README.md) | Live | App |
| [Review](features/review/README.md) | Live | App |
| [Progress: stats, goals, badges, profile](features/progress/README.md) | Live | App |
| [Settings and reminders](features/settings/README.md) | Live | App |
| [Storage, sync and backups](features/sync/README.md) | Live (direct Drive); Gateway shard sync live on Dev; [Sync v2 & Live Continuity plan](design/sync-v2/IMPLEMENTATION.md) Approved | App (+ Gateway) |
| [Platform: config, navigation, layout, i18n, themes, updates](features/platform/README.md) | Live | App |
| [Community: Circles and Leaderboard](features/community/README.md) | Coming soon | App + backend |
| [Drive Gateway](features/drive-gateway/README.md) | In progress on Dev (auth, ledger, governor, communication, shard sync, book transfers & calendar live; [Sync v2 & Live WS](work-in-progress/unified-sync-architecture/README.md) next) | Backend (Cloudflare) |
| [Control plane and admin console](features/control-plane/README.md) | In progress on Dev (Admin V3, communication & audited settings live) | Backend (Cloud Run + Neon) |

### Runbooks

- [Cloudflare, Android and configuration](operations.md)
- [Release and promotion process](releasing.md)
- [Google OAuth and APIs](setup-google.md)
- [Analytics and Drive readiness reference](analytics-and-drive-readiness.md)
- [Source index by feature](features.md): code entry points and tests, one row per feature

### Elsewhere

- [Contributing](../CONTRIBUTING.md), [shared agent instructions](../AGENTS.md), [Claude Code entry point](../CLAUDE.md), and [brand assets](../brand/README.md)
- [Iqra Planning Dashboard](https://github.com/orgs/Iqra-platform/projects/1) for issues and acceptance criteria
- [Iqra Work Files](https://drive.google.com/drive/folders/1plWifRb7eaHzOzQ7XPVLIFJivPoceKjm) for brand originals, marketing, product research and release media. It is separate from readers' Drive storage.
