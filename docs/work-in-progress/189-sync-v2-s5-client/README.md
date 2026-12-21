# Sync v2 S5.2 — client continuity

- [Issue #189](https://github.com/Iqra-platform/Iqra/issues/189) · Codex · `codex/sync-v2-s5-client` · `G:/Projects/Iqra-sync-v2-s5-client`
- [Gateway S5.1 draft](https://github.com/Iqra-platform/iqra-backend/pull/74)
- Base app develop `5d1d498`; rebase after S3/S4 integration. S5.1 must deploy before merging this branch.

Cache verified plan and effective limits from `/v1/me`, including devices, in memory only. Treat older missing live capabilities as disabled. On explicit session revocation clear only Iqra session credentials and preserve local books/notes, pause sync, and show bilingual Settings device-limit/reconnect guidance. Retain automatic sync on Free. Tests use synthetic accounts and cover old/new capabilities, native and web session revocation, reconnection, and Settings display. Owner Dev acceptance pending deployment and prior phase gates.

Local checkpoint: TypeScript app typecheck and 72 focused Angular tests passed across web Gateway session, Android Gateway session, Settings Account and SyncEngine. Backend S5.1 PR #74 CI passed both Gateway and Control Plane. S4.1 draft PR #197 CI passed verify, admin, both browser shards and preview. S3.2 final CI remains the immediate gate with backend deployment authentication unresolved.

Admin V3 follow-up: catalog defaults now match Gateway S5.1 (Free 5 devices / 0 sockets, Subscriber 10 / 10; approved transfer caps, live switch and peer TTL). Bilingual labels and safe custom-tier fallback for newly introduced live keys included. Admin build, seven edge tests and synthetic browser check passed, including Free/Subscriber effective defaults.
