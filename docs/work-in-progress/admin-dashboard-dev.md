# Admin Dev dashboard

Issue [#139](https://github.com/Iqra-platform/Iqra/issues/139) covers the backup and sync editor. Codex prepared the design correction on `codex/admin-dashboard-approved-mock` from `develop`. The [approved mock](../design/mockups/reader-communication.html) is the design reference.

## Acceptance

- Match the mock's pine navigation, gold bookmark, white work area, and two-column settings view. Move the navigation above the workspace on narrow screens.
- Provide separate screens for Drive backups, reading sync, usage limits, feature switches, subscription plans, reader messages and campaigns. Use the per-setting explanations and mirrored Arabic layout. Calculate the backup window and file size from the selected plan.
- Require review of old and new values and a reason before saving a setting. Keep plan, support and campaign behavior tied to the existing API. Gate operations on service capability. The campaign preview uses draft text and actual audience counts when available.
- On a transient launch response, retry the settings or plan GET once. Failed edits and authorization errors require their existing manual recovery.
- Build and test with synthetic fixtures before the authorized Admin Dev rollout. Verify the existing Access policy and use read-only acceptance on the hosted dashboard. The separate reader release and Gateway rollout are outside this change.

## Build and verify

Run the following from `app/`.

```sh
npx --no-install ng build admin
node --test admin/edge/*.test.mjs
node admin/settings.smoke.mjs
npx --yes wrangler@4.169.0 deploy --config wrangler.admin-dev.jsonc --dry-run
```

The browser suite covers validation, the review dialog, plan isolation and lifecycle, Arabic RTL and mobile layout, support limits and device diagnostics, and campaign drafts, preview and confirmation. The CI admin job installs its own Chromium. The Admin bundle is written to `dist/admin/browser`.

## Existing Dev deployment

[Admin Dev](https://iqra-admin-dev.ibrahim0diab.workers.dev/) is protected by Cloudflare Access. The same-origin proxy uses a short-lived Google ID token to invoke private `control-plane-dev` in Frankfurt. The Cloud Run API separately validates the Access assertion and database role. The Worker uses an existing signing secret, and its configuration disables public preview URLs. The owner role is already provisioned in Neon Dev.

Publish only the tested Admin static assets while preserving the running proxy, secret binding and Access controls. After deployment verify the protected entry page and configuration reads. Route traffic back to the previous connected Worker version if read-only acceptance fails.

## Manual Dev reading backup

The owner can open **Drive backups**, view the configured Dev pilot's current and backed-up revisions, and request **Back up now** with an audit reason. The request is queued through the same Gateway alarm that publishes daily backups. **Refresh status** reads the confirmed result. A clean checkpoint shows equal revisions and needs no upload. The manual card is available when the configured Dev pilot reports its status.
