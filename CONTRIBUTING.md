# Contributing

1. For backlog work, use the issue in the [Iqra Planning Dashboard](https://github.com/orgs/Iqra-platform/projects/1) and link the PR. For features and medium or larger issues, prepare the plan, subtasks, requirements, acceptance criteria, verification steps, and bug reproduction where applicable. Review the requirements and acceptance criteria with the owner before implementation.
2. Branch from current `develop`. For backlog work, record the assignee and exact branch on the GitHub issue before setting **In progress**, and maintain its [task handoff folder](docs/work-in-progress/README.md). Use a dedicated worktree for each feature, each medium or larger fix, and other tasks running in parallel. Open the PR against `develop`. Write user-facing changes under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) and update the feature index and related docs as needed.
3. Gather open questions at the start and ask them together. Include a mockup image or HTML prototype when it helps resolve UI questions. Once the answers settle the requirements and acceptance criteria, implement and push the feature branch for preview acceptance. Discuss backend and database options with the owner and get approval on critical decisions first.
4. Follow [local setup](README.md#getting-started) and [Google setup](docs/setup-google.md). Use focused local checks. PR CI runs the suites below. For acceptance, cover affected devices, themes and Arabic/RTL where relevant. For storage or sync, include offline and reconnect behavior using synthetic fixtures or a dedicated test account.
5. Record verified and pending checks in the PR. If verification needs web access, tell the owner and ask first. Share the task preview for early feedback. After merging to `develop`, move the item to **In review** and send the Dev version, preview and APK links or build status, what to test, and edge cases. Move the item to **Pilot** after owner testing and approval. See [releasing](docs/releasing.md) for production promotion and branch cleanup.

Get owner approval for the specific Cloudflare or Google Cloud Console changes before applying them. Get a second approval immediately before dangerous changes, with the impact and rollback or recovery explained. In the final handoff, list what changed and why, include verification and remaining checks, and keep secrets out of the report.

## Backlog

Set the issue type, such as Feature, Bug, or Task, and apply relevant existing labels for the area or work involved. Assign a provisional effort estimate from 1 to 10, where 1 is a small focused change and 10 is a large effort likely to need subtasks. Include implementation and verification in the estimate. Revisit it when scope becomes clearer.

```sh
npm test -- --watch=false
npm run build
npx playwright install chromium
npm run e2e
```

Use adjacent unit tests and the existing feature abstractions. See [AGENTS.md](AGENTS.md) and the [documentation index](docs/README.md).

## Status reports

When the owner asks for status, report these items using the latest verified deployment and project information. Flag anything that could not be verified and distinguish deployed builds from commits awaiting deployment.

1. **Active work** — issue or feature, assignee, branch, PR if available, stage, and next action or blocker. Include items in review or in Pilot and their candidate versions where known.
2. **Suggested next** — one backlog item with its issue link, estimated effort, and a short reason.
3. **Dev and production** — for each environment, include the current version, web link, and direct APK download link. Include the Android build number if available. Mark an unpublished APK as pending or unavailable.
4. **Only in Dev** — list the deployed features and fixes absent from the verified production release. Compare their actual source commits so the list reflects what readers can test.
5. **Needs your attention** — pending questions, decisions, approvals, test requests, or other information the owner needs.
