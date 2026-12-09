# Iqra

Iqra (اقرأ) is an offline-capable PDF and EPUB reader for the web and Android. It keeps a local library and can sync books, reading progress, highlights, and notes with the reader's Google Drive.

[Open Iqra](https://iqra.ibrahim0diab.workers.dev/) · [Roadmap](https://github.com/orgs/Iqra-platform/projects/1) · [Changelog](CHANGELOG.md)

## Getting started

Install Node 24 and run the following from the repository root.

```sh
cd app
npm ci
npm start
```

Open `http://localhost:4200`. See [Contributing](CONTRIBUTING.md) for Google setup, tests, and the branch workflow.

## Explore the project

| Section | What it covers |
| --- | --- |
| [Knowledge base](docs/README.md) | **Start here.** Architecture, data model, APIs, flows, edge cases and scenarios by mega feature, for the app and the [backend](https://github.com/Iqra-platform/iqra-backend) |
| [Target architecture](docs/system/target-architecture.md) | App, Drive Gateway, control plane and admin console; decisions waiting for the owner |
| [Source index](docs/features.md) | Source entry points and tests per feature |
| [High-level design](docs/system/overview.md) | Platforms, infrastructure, data boundaries, and repo ownership |
| [Low-level design](docs/system/app-architecture.md) | Storage, sync, reader, imports, and authentication internals |
| [Drive Gateway ADR](docs/system/decisions/adr-drive-gateway.md) | **Accepted.** Server-held Google tokens, per-reader budgets, abuse control and the admin console scope |
| [Cost model and billing protection](docs/system/cost-model-and-billing-protection.md) | **Key reference.** Per-service costs from 10K to 10M MAU, hard spending limits and owner setup steps |
| [Sync policy](docs/features/sync/sync-policy.md) | When each kind of data saves, uploads and polls; remote-configurable limits |
| [Remote configuration](docs/features/platform/remote-config.md) | One config file for web, Android and desktop; caching, fallbacks and kill switches |
| [Backend guidelines](docs/system/backend-guidelines.md) | Database portability, expand → migrate → contract, Cloud Run cold starts |
| [Operations](docs/operations.md) | Cloudflare, configuration, Android delivery, and rollback |
| [Release process](docs/releasing.md) | Acceptance testing on `develop` and promotion to `main` |
| [Brand and product assets](brand/README.md) | Logos, screenshots, and product reference |

`app/` contains the Angular PWA, Capacitor Android project, and tests. `docs/` contains versioned engineering documentation. `brand/` contains product assets. `.github/` contains CI and release workflows. `services/` currently contains the paused feedback Worker.

[Privacy](https://iqra.ibrahim0diab.workers.dev/privacy.html) · [Terms](https://iqra.ibrahim0diab.workers.dev/terms.html) · [License](LICENSE)
