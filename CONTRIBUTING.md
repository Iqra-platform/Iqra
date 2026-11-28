# Contributing

1. Pick or create an issue in the [Iqra Roadmap](https://github.com/orgs/Iqra-eReader/projects/1). Include acceptance criteria and link the PR.
2. Branch from `develop` and open the PR against `develop`. Write the user-facing change under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).
3. Follow [local setup](README.md#getting-started) and [Google setup](docs/setup-google.md). Run the checks below from `app/`.
4. For affected UI, test phone and desktop, light and dark themes, and Arabic/RTL. For storage or sync, test offline and reconnect behavior with synthetic fixtures or a dedicated test account.
5. Add verification results to the PR. After merge, the protected `develop` preview is used for acceptance testing. See [releasing](docs/releasing.md) for promotion and hotfixes.

```sh
npm test -- --watch=false
npm run build
npx playwright install chromium
npm run e2e
```

Use adjacent unit tests and the existing feature abstractions. See [AGENTS.md](AGENTS.md) and the [documentation index](docs/README.md).
