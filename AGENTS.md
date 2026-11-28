# Working on Iqra

Start at [docs/README.md](docs/README.md). Use the [feature index](docs/features.md) to find entry points and tests. Read the relevant [high-level](docs/architecture/high-level.md) and [low-level design](docs/architecture/low-level.md) before changing storage, sync, reading, or deployments.

- Branch feature work from `develop` and open a PR to `develop`. Test the candidate on the protected `develop` preview and promote it directly to `main` after approval using [the release process](docs/releasing.md).
- Keep Angular feature code and adjacent unit tests in `app/src/app`; keep browser scenarios in `app/e2e`. Reuse the existing localization, tokens, data model, and platform adapters.
- Preserve offline operation, backward-compatible sync and backups, Arabic and RTL behavior, and native/web differences. Never use a real reader's books or credentials as fixtures.
- Use `npm ci` from `app/`. Run unit tests, a production build, and the relevant Playwright scenarios. Record what was verified in the PR.
- Keep environment values in the [configuration layer](docs/operations.md) and credentials in platform secret stores. Never commit keys, tokens, keystores, or local generated output.
- Update the feature index and relevant design or runbook when behavior changes. Track work in the linked GitHub Project and user-facing changes under Unreleased.
