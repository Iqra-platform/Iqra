# Contributing

1. Pick or create an issue in the [Iqra Planning Dashboard](https://github.com/orgs/Iqra-platform/projects/1) and link the PR. For features and medium or larger issues, prepare the plan, subtasks, requirements, acceptance criteria, verification steps, and bug reproduction where applicable. Review the requirements and acceptance criteria with the owner before implementation.
2. Branch from `develop` and open the PR against `develop`. Write the user-facing change under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).
3. Gather open questions at the start and ask them together. Include a mockup image or HTML prototype when it helps resolve UI questions. Once the answers settle the requirements and acceptance criteria, implement and push the feature branch for preview acceptance. Discuss backend and database options with the owner and get approval on critical decisions first.
4. Follow [local setup](README.md#getting-started) and [Google setup](docs/setup-google.md). Use focused local checks. PR CI runs the suites below. For acceptance, cover affected devices, themes and Arabic/RTL where relevant. For storage or sync, include offline and reconnect behavior using synthetic fixtures or a dedicated test account.
5. Record verified and pending checks in the PR. If verification needs web access, tell the owner and ask first. Send the deployed feature or fix branch preview with the change summary, what to test, and edge cases for the owner to check end to end. Get approval before merging to `develop`. See [releasing](docs/releasing.md) for production promotion, which requires separate explicit authorization.

Get owner approval for the specific Cloudflare or Google Cloud Console changes before applying them. Get a second approval immediately before dangerous changes, with the impact and rollback or recovery explained. In the final handoff, list what changed and why, include verification and remaining checks, and keep secrets out of the report.

```sh
npm test -- --watch=false
npm run build
npx playwright install chromium
npm run e2e
```

Use adjacent unit tests and the existing feature abstractions. See [AGENTS.md](AGENTS.md) and the [documentation index](docs/README.md).
