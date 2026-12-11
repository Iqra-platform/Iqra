# Backend master implementation plan

**11 December plan amendment.** E0 freezes change envelopes, cursor/response headers, schema and config bounds. E2 owns transactional storage and scheduling. E3 owns journal, pulls and daily checkpoints. E5 integrates timers, hints and offline replay. E8 measures costs and recovery before E9 cutover. M1 requires two devices to see an edit before Drive publication. [Reading-change contract](../../features/drive-gateway/reading-changes.md).


**Status:** Proposed for owner approval (10 December 2026). Nothing in the production backend is built before approval. · **Scope:** the Drive Gateway, control plane, admin console and the app's move onto them · **Repos:** [iqra-backend](https://github.com/Iqra-platform/iqra-backend) (Gateway, control plane, contracts) and this repo (app, admin console, KB)

## How to use this plan (for every agent)

1. **Start here, then open only your task's card** in its epic file. Each card lists the specs to read; the KB is the single source of truth. Read the specs, not old conversations.
2. **Read the shared rules once:** [backend guidelines](../../system/backend-guidelines.md), [state store contract › layers](../../features/drive-gateway/state-store-contract.md#layers) and the [working agreements](../../../AGENTS.md).
3. **Claim the task.** On its GitHub issue, record the assignee (person or agent) and the exact branch, then move it to *In progress*. Create the [task handoff folder](../../work-in-progress/README.md).
4. **Stay inside the card's `Touches` list.** If a spec is wrong or incomplete, fix the KB page in the same PR and say so. Never fork the design in code.
5. **Contracts are frozen after M0.** A change to an OpenAPI path, message schema, error code, DDL or port signature needs a KB change first and owner approval, because other agents build against them.
6. **Done** means the [Definition of Done](#definition-of-done) below, plus the card's own checks.

## Decisions this plan implements

[Drive Gateway ADR](../../system/decisions/adr-drive-gateway.md) · [State store ADR (Hybrid A, thin ledger, reliability amendments)](../../system/decisions/gateway-state-store-options.md) · [G1–G8](../../system/target-architecture.md#decisions) (G4 pending) · [Cost model](../../system/cost-model-and-billing-protection.md)

## Epics

| Epic | Goal | Repo | File |
| --- | --- | --- | --- |
| **E0 Foundations and contracts** | Repo, CI, frozen contracts, ports, schemas, environments | backend | [E0](epics/E0-foundations.md) |
| **E1 Auth and sessions** | Code exchange, grant, Iqra sessions, web cookie and CSRF, Android sign-in | backend | [E1](epics/E1-auth.md) |
| **E2 Ledger, budgets and protection** | Ledger runtime, reserve and commit, thresholds, ladder, governor, alarm and outbox, deletion | backend | [E2](epics/E2-ledger.md) |
| **E3 Sync** | State, reads, adoption, copy-on-write writes, batch | backend | [E3](epics/E3-sync.md) |
| **E4 Transfers and Calendar** | Downloads, restores, uploads, Calendar proxy | backend | [E4](epics/E4-transfers.md) |
| **E5 App integration** | The app moves to the Gateway; G6 Android config | app | [E5](epics/E5-app.md) |
| **E6 Control plane** | Spring service: register, ingest, admin API, analytics, retention | backend | [E6](epics/E6-control-plane.md) |
| **E7 Admin console** | Reader support, actions, analytics views | app (`admin/`) | [E7](epics/E7-admin.md) |
| **E8 Proof-of-concept verification** | Load, cost and failure measurements; security checks; cost model update | both | [E8](epics/E8-verification.md) |
| **E9 Launch readiness** | Observability, production setup, rollout, runbooks, G4 follow-up | both | [E9](epics/E9-launch.md) |

## Order, dependencies and parallel lanes

```mermaid
flowchart LR
  subgraph P0[Phase 0: must finish first]
    T01[E0.1 repo + CI] --> T02[E0.2 contracts]
    T01 --> T03[E0.3 core types, ports, fakes, contract tests]
    T01 --> T04[E0.4 control-plane schema]
    T05[E0.5 environments: owner actions]
  end
  P0 --> M0{{M0 contracts approved}}
  M0 --> A[Lane A: E1 auth]
  M0 --> B[Lane B: E2.1 → E2.2 → E2.3 / E2.4 / E2.5 / E2.6]
  M0 --> C[Lane C: E3 sync]
  M0 --> D[Lane D: E4 transfers]
  M0 --> F[Lane F: E6 control plane]
  M0 --> G[Lane G: E7 admin console, against mocks]
  E51[E5.1 G6 Android config: can start now] -.-> M1
  A & B & C & D --> M1{{M1 Gateway PoC on Dev}}
  M1 --> E5[E5.2–E5.6 app on Gateway]
  M1 --> E8[E8 verification]
  F & G --> M3{{M3 control plane + console on Dev}}
  E5 & E8 --> M2{{M2 measured cost + failure report}}
  M2 & M3 --> E9[E9 launch readiness] --> M4{{M4 production go}}
```

| Rule | Why |
| --- | --- |
| **E0.1–E0.4 come first, and M0 is an owner gate** | Every lane builds against the same OpenAPI, messages, DDL and ports |
| **Lanes A–D can run in parallel after M0.** They meet only through the `LedgerClient` port and E0.3's fakes. Lane C and D tests use `FakeLedger`, `FakeDrive` and `FakeGovernor` until E2.2 lands | No lane waits for another's code |
| **No two agents edit the same file.** The ledger Durable Object class (`adapters/cloudflare/ledger/ReaderLedger.ts`) is created by E2.1 as a thin dispatcher. Each lane adds its own command module (`core/<area>.ts`, `adapters/cloudflare/ledger/<area>.repo.ts`) and registers it in its own file | Avoids merge conflicts between agents |
| **E6 and E7 depend only on E0.2 and E0.4**, not on the Gateway's code | The control plane can be built and tested with recorded messages |
| **E5.1 is independent** of everything else and can start now | Small app-only change (G6) |
| **E5.2+ starts after M1.** It may start earlier against the contract mock server (E0.2), but merges only after M1 | The app should integrate a real, deployed Gateway |
| **E8 starts at M1**; its harness (E8.1) can be built in parallel with lanes A–D | Measurements need a working Gateway |

## Milestones

| Milestone | Contents | Acceptance (owner) |
| --- | --- | --- |
| **M0: contracts approved** | E0.1–E0.4 merged; E0.5 environments ready | Owner reviews the OpenAPI, message schemas, ledger DDL, Postgres DDL and port signatures. After this they change only through the KB with approval |
| **M1: Gateway PoC on Dev** | E1, E2, E3, E4 deployed to the Dev Worker; a Dev app build can use it behind a flag | With test accounts: web sign-in without any Google token in the browser; two devices sync and resolve a conflict; a book downloads and uploads; a script is stopped at its budget |
| **M2: measured cost and failure report** | E8 done; cost model and ADR figures replaced with measurements | Report shows measured rows written per operation, requests per reader-day, latency p50/p95, and passing failure-injection tests. Owner approves the updated cost model |
| **M3: control plane and console on Dev** | E6, E7 deployed to Dev | Owner finds a reader, suspends and restores them, changes a limit, and sees analytics from synthetic traffic |
| **M4: production go** | E5 complete with Android; E9 done | Owner approves promotion per the [release process](../../releasing.md) |

## Definition of Done

Shared by every task, in addition to the card's own checks:

- [ ] Code follows the [backend guidelines](../../system/backend-guidelines.md) and [layer rules](../../features/drive-gateway/state-store-contract.md#layers); no secret, token, real reader data or real book in the repo or in tests.
- [ ] Unit tests for every rule in the card; contract tests pass where the card touches a port; CI is green.
- [ ] Every new log line carries `requestId` and `accountId` only (no email, file names or content).
- [ ] The KB pages the card references are still true. Where behaviour differs, the page is updated in the same PR.
- [ ] The PR description lists the tested commit, what was verified, and the card's manual review steps with results.
- [ ] Changes to Cloudflare, Google Cloud or Neon settings were proposed to the owner and approved before they were applied ([working agreements](../../../AGENTS.md)).

## Effort and tracking

Each card gives an effort estimate (1–10) and a type. Create one GitHub issue per card in the project board, titled with its ID (for example `E2.2 Usage reserve and commit`), and link the card.
