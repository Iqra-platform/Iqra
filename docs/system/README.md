# System

Cross-cutting design that every feature relies on.

| Page | Covers | Status |
| --- | --- | --- |
| [Overview](overview.md) | Platforms, infrastructure, repositories and boundaries | Live |
| [Product strategy and roadmap](product-strategy.md) | Positioning, community direction, 4-track roadmap, monetization guardrails and decision register | Approved |
| [App architecture](app-architecture.md) | Storage, sync, readers, imports and authentication inside the app | Live |
| [Data model](data-model.md) | Every record: on the device, in the reader's Drive, in the Gateway ledger, in Postgres | Live (app) · Approved (server) |
| [Target architecture](target-architecture.md) | App, Drive Gateway, control plane and admin console together; trust boundaries | Approved (ADR) · details Proposed |
| [Cost model and billing protection](cost-model-and-billing-protection.md) | Cost per service from 10K to 10M MAU, hard limits, owner setup steps | Live reference |
| [Backend guidelines](backend-guidelines.md) | Database portability, expand → migrate → contract, Cloud Run cold starts | Approved |
| [Decisions (ADRs)](decisions/README.md) | Why the main choices were made | — |
| [Operations](../operations.md) and [releasing](../releasing.md) | Environments, deployments, releases | Live |
