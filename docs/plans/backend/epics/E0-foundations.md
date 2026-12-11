# E0 Foundations and contracts

Include the new change protocol in OpenAPI, schemas, ledger migrations, fake ports and contract fixtures at M0. [Reading-change contract](../../../features/drive-gateway/reading-changes.md).


**Must finish before any other backend epic.** It ends at milestone **M0**, where the owner approves the contracts. [Master plan](../README.md)

---

## E0.1 Repository, tooling and CI

**Effort** 4 · **Type** chore · **Depends on** — · **Repo** iqra-backend

**Purpose.** Give every agent the same workspace, commands and CI so lanes can work in parallel without setup drift.

**Scope:**

- npm workspaces with `packages/contracts`, `packages/sync-core` and `gateway`, on TypeScript strict and ESLint;
- the `no-restricted-imports` rule from the [layer rules](../../../features/drive-gateway/state-store-contract.md#layers);
- Vitest with `@cloudflare/vitest-pool-workers`;
- Wrangler config with `dev` and `production` environments (no secrets);
- a `control-plane` Spring Boot 3 / Java 21 skeleton with Gradle and Testcontainers Postgres;
- GitHub Actions: lint, typecheck and unit tests for TypeScript; `./gradlew test` for Java;
- `README` commands: `npm ci`, `npm test`, `npm run dev`;
- CODEOWNERS.

**Out of scope:** feature code, cloud resources.

**Touches:** repo root, `gateway/` skeleton (`src/http/index.ts` returning `GET /v1/health`), `control-plane/` skeleton, `.github/workflows/`.

**Specs:** [Drive Gateway › code layout](../../../features/drive-gateway/README.md#code-layout), [backend guidelines](../../../system/backend-guidelines.md).

**Tests:** CI runs on a PR and fails on an import from `adapters/` inside `core/` (add a deliberate failing fixture test for the lint rule).

**Manual review:**

1. Clone the repo, then run `npm ci && npm test`: green.
2. `npm run dev -w gateway`, then `curl localhost:8787/v1/health` → `{"ok":true}`.
3. `cd control-plane && ./gradlew test`: green.

**Done when:** CI passes on `develop`, and the commands above work on a clean machine.

---

## E0.2 Contracts package: OpenAPI, errors, messages, limits keys

**Effort** 6 · **Type** feature · **Depends on** E0.1 · **Repo** iqra-backend `packages/contracts`

**Purpose.** Turn the KB API and message specs into machine-checked contracts every lane builds against.

**Scope:**

- `openapi/gateway-public.yaml` (OpenAPI 3.1): every endpoint in the [Gateway API](../../../features/drive-gateway/api.md), with request and response schemas, examples, headers and the error model.
- `openapi/gateway-internal.yaml`: the internal endpoints, including the HMAC header scheme.
- `openapi/control-plane-internal.yaml`: `POST /internal/ingest`.
- `openapi/control-plane-admin.yaml`: the [admin API](../../../features/control-plane/README.md#admin-api-called-by-the-admin-console).
- `messages/*.schema.json`: one per kind in the [message catalogue](../../../features/control-plane/usage-analytics.md#message-catalogue).
- `errors.ts`: codes, HTTP status and default messages.
- `limits.ts`: every limits key with type, unit, default per plan, min and max. Sources: the [ADR budgets](../../../system/decisions/adr-drive-gateway.md#budgets-and-limits) and the configuration sections of the feature pages.
- Generated TypeScript types.
- A mock server script (`npm run mock -w contracts`, Prism) for the app and console lanes.

**Out of scope:** implementations.

**Design notes:**

- The HMAC scheme is `Iqra-Signature: t=<unix>,v1=<hex HMAC-SHA-256(key, t + "\n" + METHOD + "\n" + path + "\n" + sha256(body))>`, with a 300 s window and the key ID in `Iqra-Key-Id`.
- Every error body matches `{error, message, retryAfterSec?, limit?, rev?, until?, reasonCode?}`.

**Tests:** `redocly lint` passes. Each example validates against its schema, and each message schema has a valid and an invalid fixture.

**Manual review:** open the OpenAPI in a viewer, compare endpoint by endpoint with [api.md](../../../features/drive-gateway/api.md), and check the examples read correctly.

**Done when:** the KB and the contract say the same thing. The owner reviews this at **M0**.

---

## E0.3 Core types, ports, fakes and the ledger contract test suite

**Effort** 6 · **Type** feature · **Depends on** E0.1 (E0.2 types once available) · **Repo** iqra-backend `gateway/src/{core,ports}`, `gateway/test/`

**Purpose.** Let lanes A–D build in parallel against stable interfaces and shared fakes.

**Scope:**

- **TypeScript interfaces:** `LedgerClient`, `LedgerRepository`, `ShortWindowCounter`, `GovernorPort`, `EventSink`, `LimitsSource`, `DriveClient`, `CalendarClient`, `OAuthClient`, `Clock`, `Ids`, `Crypto`, exactly as in the [state store contract](../../../features/drive-gateway/state-store-contract.md).
- **Core types:** `Ctx`, `LedgerError`, `CostedOp`, `Reservation`, `ShardCommit`, `LedgerExportV1`.
- **In-memory fakes:** `FakeLedger` (a reference implementation of `LedgerClient` over `MemoryLedgerRepository`), `FakeDrive` (files, appDataFolder, injectable latency and failures), `FakeGovernor`, `FakeClock`, `RecordingEventSink`.
- **`test/contract/ledger.contract.ts`:** the behaviour suite, parameterised by a factory. It starts with authorize, reserve and commit, CAS and outbox cases. Each lane adds cases for its commands in its own file (`ledger.contract.<area>.ts`).

**Out of scope:** the Durable Object adapter (E2.1).

**Tests:** the contract suite runs green against `FakeLedger`.

**Manual review:** read `ports/*.ts` beside the contract page; every method and error in the page exists, and nothing extra does.

**Done when:** owner-reviewed at **M0**. After that, port changes need a KB change.

---

## E0.4 Control-plane database schema

**Effort** 4 · **Type** feature · **Depends on** E0.1 · **Repo** iqra-backend `control-plane/src/main/resources/db/changelog`

**Purpose.** Freeze the Postgres schema that E6 and E7 build on.

**Scope:** Liquibase changelogs for:

- the [control plane tables](../../../features/control-plane/README.md#data-model), including `abuse_markers` and `processed_events`;
- the [analytics tables](../../../features/control-plane/usage-analytics.md#data-model-postgres-liquibase), with monthly partitions for `reader_usage_daily`;
- roles: `iqra_app` (no `UPDATE`/`DELETE` on `audit_log`) and `iqra_migrator`.

It must follow [expand → migrate → contract](../../../system/backend-guidelines.md#expand--migrate--contract).

**Tests:** a Testcontainers test applies the changelog to empty Postgres 16 and checks:

- the constraints;
- that `iqra_app` cannot update `audit_log`;
- that partitions are created and an insert routes correctly.

**Manual review:** `./gradlew test`; read the generated schema (`pg_dump --schema-only` from the test container log) against the KB tables.

**Done when:** owner-reviewed at **M0**.

---

## E0.5 Environments and external setup (owner actions)

**Effort** 3 · **Type** chore · **Depends on** — · **Owner approval required for every external change**

**Purpose.** Prepare the Dev environment the PoC runs in, without touching production.

**Scope:** the agent writes a checklist in [operations](../../../operations.md) and proposes each step to the owner. The owner approves and applies it, or lets the agent apply it after approval:

1. **Buy the domain (G2):** `app.`, `api.` and `admin.` hosts; Dev uses `api-dev.` and `app-dev.`.
2. **Google Cloud Dev project:**
   - an OAuth consent screen in Testing with test users;
   - a confidential **Web** OAuth client with redirect URIs for Dev;
   - the Drive and Calendar APIs enabled;
   - the per-user quota set to 10,000 units a minute.
3. **Cloudflare:**
   - Dev Worker `iqra-gateway-dev` with Durable Object bindings (`READER_LEDGER`, `GOVERNOR`, `CONTROL`) and the `cp-inbox` and `cp-inbox-dlq` queues;
   - Workers Free for Dev.
4. **Neon:** project `iqra-control-dev` (Free).
5. **Cloud Run:** the `control-plane-dev` service per the fences in the [cost model setup](../../../system/cost-model-and-billing-protection.md#setup-steps-for-the-owner).
6. **Secrets,** in the Worker and Cloud Run secret stores only:
   - the OAuth client secret;
   - `ROUTING_SECRET`;
   - `TOKEN_KEY_v1`;
   - the JWT signing key `JWT_ED25519_v1`;
   - `CP_HMAC_KEY_v1`.
7. **Synthetic test accounts and synthetic books,** never a real reader's.

**Done when:** the Dev hosts answer `GET /v1/health`, and the secrets exist (names only are listed in the PR).
