# Control-plane backend guidelines: database portability, migrations and cold starts

**Status:** reference for when backend work starts (9 December 2026). No backend exists yet.

The approved design puts the request path in the [Drive Gateway](decisions/adr-drive-gateway.md) on Cloudflare. Spring on Cloud Run and Neon PostgreSQL form the **control plane**:

- accounts and entitlements;
- subscriptions;
- the admin API;
- usage summaries;
- the audit log.

These guidelines keep that control plane portable and cheap.

## Keep the database portable

Iqra uses Neon as a hosted PostgreSQL, not as a platform. Moving to another PostgreSQL host (Cloud SQL, AlloyDB, Supabase, RDS, self-hosted) must take a `pg_dump` and a connection-string change.

**Avoid these Neon-specific features in the schema or application logic:**

| Feature | Why avoid | Use instead |
|---|---|---|
| Neon branching as part of app logic (creating branches per tenant or request) | Neon-only API | Branches only for development and preview environments |
| Neon Auth, the Neon Data API, Neon-provided HTTP or WebSocket drivers in the backend | Ties the code to Neon services | Spring Security with standard JDBC (PgJDBC) |
| Neon-only extensions such as `neon`, `neon_utils` and `pg_session_jwt` | Not available on other hosts | Extensions every major host offers: `pgcrypto`, `pg_trgm`, `citext`, `btree_gin` |
| Assuming scale-to-zero behaviour, such as long first-query timeouts built into logic | Other hosts behave differently | Normal connection timeouts and retries |
| Session-level state through the pooled endpoint: `LISTEN/NOTIFY`, session advisory locks, `SET` outside a transaction, cross-transaction prepared statements | Breaks with PgBouncer transaction pooling on any host | Transaction-scoped locks (`pg_advisory_xact_lock`), `SET LOCAL`, a direct connection for migrations |

**Safe and portable to use freely:**

- tables, constraints (`PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `CHECK`), `NOT NULL` and defaults;
- indexes, including partial, expression and GIN indexes;
- `JSONB`, arrays, enums (or `CHECK` lists, which are easier to change);
- generated columns, CTEs, window functions, `INSERT … ON CONFLICT`, row-level locks;
- standard extensions from the list above;
- views and materialized views.

**Triggers and stored procedures** are standard PostgreSQL and portable, so they are not a lock-in risk.

- Keep business logic in Spring, where it is tested and visible.
- Limit triggers to mechanical jobs such as `updated_at`. Avoid procedures that hide domain rules.

## Expand → migrate → contract

During a release, old and new code run at the same time:

- Cloud Run overlaps revisions.
- The Gateway can call either revision.
- Older app versions stay installed.

A migration that renames or drops something in one step breaks whichever version runs against the new schema. Expand → migrate → contract splits every breaking change into compatible steps, each released on its own.

**Example: rename `accounts.display_name` to `accounts.name`.**

| Step | Release | Database (Liquibase) | Application |
|---|---|---|---|
| 1. Expand | v1 | Add `name`, nullable | Writes both columns, reads `name` with a fallback to `display_name` |
| 2. Migrate | v1, after deploy | Backfill `name` in batches; then add `NOT NULL` | Same |
| 3. Switch | v2 | — | Reads and writes only `name` |
| 4. Contract | v3, after v1 is gone everywhere | Drop `display_name` | — |

The changesets for steps 1, 2 and 4:

```yaml
databaseChangeLog:
  - changeSet:
      id: 2027-01-10-accounts-name-expand
      author: iqra
      changes:
        - addColumn:
            tableName: accounts
            columns:
              - column: { name: name, type: text }
      rollback:
        - dropColumn: { tableName: accounts, columnName: name }

  - changeSet:
      id: 2027-01-10-accounts-name-backfill
      author: iqra
      runInTransaction: false
      changes:
        - sql:
            sql: >
              UPDATE accounts SET name = display_name
              WHERE id IN (SELECT id FROM accounts WHERE name IS NULL LIMIT 10000)
      # Rerun until no rows change; for large tables run it as a job, not at startup.

  - changeSet:
      id: 2027-01-10-accounts-name-not-null
      author: iqra
      preConditions:
        - onFail: HALT
        - sqlCheck: { expectedResult: 0, sql: "SELECT count(*) FROM accounts WHERE name IS NULL" }
      changes:
        - addNotNullConstraint: { tableName: accounts, columnName: name }

  # Released later, once no deployed revision reads display_name:
  - changeSet:
      id: 2027-02-01-accounts-name-contract
      author: iqra
      changes:
        - dropColumn: { tableName: accounts, columnName: display_name }
```

**Rules:**

- Every changeset has an id, an author and a rollback where one is possible.
- Never edit a changeset after it has run anywhere.
- Run migrations as a separate job before the new revision takes traffic, over a **direct** (non-pooled) connection.
- Contract steps ship at least one release after the code stopped using the old shape.

## Cloud Run cold starts

The control plane is off the reading path, so a cold start delays only:

- admin actions;
- store webhooks;
- hourly usage summaries.

**Target:** p95 cold start under 3 s. `min-instances` stays 0, as the [billing protection](cost-model-and-billing-protection.md#billing-protection-per-service) requires.

| Technique | When | Notes |
|---|---|---|
| **Startup CPU boost** | From the start | Extra CPU only during startup; large effect on JVM start |
| **Jib** container builds | From the start | Small layered images without a Dockerfile; faster pulls and deploys |
| **JVM flags** | From the start | `-XX:TieredStopAtLevel=1` for quicker warm-up; `-XX:+UseSerialGC` on 1 vCPU; `-XX:MaxRAMPercentage=75` |
| **Trim auto-configuration** | From the start | Add only needed starters; exclude unused auto-configurations; avoid classpath scanning of large packages |
| **Lazy initialization** | Measure first | `spring.main.lazy-initialization=true` shortens start but moves cost to the first request; keep it only if the first request stays fast |
| **AppCDS** (Spring Boot class data sharing) | If measured p95 is over 3 s | Training run at build time; typically cuts startup by a third with no code changes |
| **Spring AOT + GraalVM native image** | Only if still over target after AppCDS | Very fast start and low memory, but longer builds and reflection configuration; last resort |

Measure each step on a deployed revision: cold start time from logs, first-request latency and memory. Record the results in the backend's runbook before adding the next technique.
