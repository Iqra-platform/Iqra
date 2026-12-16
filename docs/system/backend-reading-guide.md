# How to read the backend design

Follow one highlight from a phone to a tablet, then to Drive. The feature pages are the design contract; task cards describe how to build and verify it.

| Order | Read | Question to answer |
| --- | --- | --- |
| 1 | [Target architecture](target-architecture.md) | Which requests reach the Worker, reader ledger, Google and control plane? |
| 2 | [Data model](data-model.md) and [reader ledger schema and example rows](../features/drive-gateway/reader-ledger.md#schema) | Which store owns each value? Read the SQL columns alongside the example rows for sessions, grants, usage, shards and the outbox. |
| 3 | [Reading changes](../features/drive-gateway/reading-changes.md) | Trace the local edit, journal revision, winning record, client cursor and daily manifest. The storage table explains each new field. The HTTP table pairs validation with reads, mutations, acknowledgement and errors. Finish with the acceptance scenarios. |
| 4 | [Gateway API](../features/drive-gateway/api.md), [sessions](../features/accounts/sign-in-and-sessions.md), [limits](../features/drive-gateway/limits-and-abuse.md) and [book transfers](../features/drive-gateway/book-transfers.md) | Which caller is authorized? What gets reserved, streamed, committed or rejected on each route? |
| 5 | [Control plane](../features/control-plane/README.md), [usage analytics](../features/control-plane/usage-analytics.md) and [retention](../features/accounts/data-retention.md) | Trace account registration, usage events, Postgres tables and deletion. |
| 6 | [State store contract](../features/drive-gateway/state-store-contract.md), [implementation plan](../plans/backend/README.md) and [sync tasks](../plans/backend/epics/E3-sync.md) | Which interfaces, migrations, failure tests and owner reviews precede deployment? |
