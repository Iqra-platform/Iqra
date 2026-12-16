# Accounts and sessions

**Status:** Live: Google sign-in with tokens on the device. Proposed: Iqra sessions issued by the Drive Gateway, with no Google token on any device. · **Repo:** app + backend · **Related:** [Drive Gateway](../drive-gateway/README.md), [ADR](../../system/decisions/adr-drive-gateway.md)

## Purpose and scope

Who the reader is, how they sign in, how each device stays signed in, and what happens when they sign out, change device, are blocked or delete their account. Out of scope: plans and payments ([control plane](../control-plane/README.md)).

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Google sign-in today (web GIS tokens, Android native) | Live | [App architecture](../../system/app-architecture.md) | `auth/auth.service.ts`, `auth/native-auth.service.ts`, `auth/scope-grant.ts` | `auth/*.spec.ts` |
| Sign-in through the Gateway and Iqra sessions | Approved | [Sign-in and sessions](sign-in-and-sessions.md) | — | — |
| Account lifecycle: first sign-in, devices, sign-out, re-consent, deletion | Approved | [Account lifecycle](account-lifecycle.md) | — | — |
| Data retention and deletion policy | Approved | [Data retention](data-retention.md) | — | — |
| Clear this device on sign-out | Live | [Settings](../settings/README.md) | `settings/account.section.ts`, `settings/clear-device.ts` | `account.section.spec.ts` |

## Data owned

Today: the Google access token in memory and the signed-in profile on the device. Proposed: sessions and the Google grant in the [reader ledger](../drive-gateway/reader-ledger.md); the account row in [Postgres](../control-plane/README.md#data-model).

## Cross-cutting rules

- Signing in or out never deletes local reading data unless the reader ticks *Clear this device*.
- A blocked or signed-out reader keeps reading offline; only Drive actions stop.

## Open questions

G2 domain, G3 web session storage and G7 account deletion are approved ([decisions](../../system/target-architecture.md#decisions)); retention is in [data retention](data-retention.md).
