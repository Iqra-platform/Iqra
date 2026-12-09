# Platform

**Status:** Live · **Repo:** app

## Purpose and scope

What every screen relies on: remote configuration and kill switches, navigation and Android Back, sheets, the desktop web layout, Arabic and English with RTL, themes, analytics wiring and app updates.

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Remote configuration and kill switches | Live (web) · Android pending [G6](../../system/target-architecture.md#decisions-waiting-for-the-owner) | [Remote config](remote-config.md) | `core/remote-config.ts`, `public/config/v1.json` | `remote-config.spec.ts` |
| Navigation: five tabs, Android Back fallbacks | Live | Page pending | `app.ts`, `ui/back-fallback.ts`, `app.routes.ts` | [navigation.spec.ts](../../../app/src/app/../../e2e/navigation.spec.ts) |
| Sheets and the sheet stack | Live | [App architecture](../../system/app-architecture.md) | `ui/sheet.component.ts`, `ui/sheet-stack.service.ts` | `ui/*.spec.ts` |
| Desktop web layout (≥ 1024 px) | Live · v4 in development | [Desktop web](desktop-web.md) | `app.desktop.css`, `core/viewport-layout.ts`, `profile/account-menu.component.ts` | navigation tests |
| Language, RTL and copy | Live | [Voice and tone](../../design/voice-and-tone.md) | `core/app-language.ts`, `ui/copy.ts` | unit tests |
| Themes: Modern, Calm, Dark, System | Live | [Palette](../../design/palette-warm-paper-olive.md) | `ui/tokens.css`, `settings/appearance.section.ts` | settings tests |
| App updates: web service worker, Android release manifest | Live | [Operations](../../operations.md) | `core/app-update.ts` | unit tests |

## Cross-cutting rules

- Offline first: no screen may wait on the network to show local data.
- Arabic is formal in the app; layouts mirror with document direction.
