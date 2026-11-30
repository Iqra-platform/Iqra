# Working on Iqra

Start at [docs/README.md](docs/README.md). Use the [feature index](docs/features.md) to find entry points and tests. Read the relevant [high-level](docs/architecture/high-level.md) and [low-level design](docs/architecture/low-level.md) before changing storage, sync, reading, or deployments.

## Working agreements

- GitHub access to push, check CI, and merge completed work into `develop`, and read-only verification of its normal deployment are preapproved. Ask before other web access. Use local repository files and tools by default.
- Before changing Cloudflare or Google Cloud Console, explain the proposed change, its purpose, and the affected environment, and get the owner's approval. For dangerous changes, get a second explicit approval immediately before applying them. Examples include destructive changes, production changes that could disrupt service, and changes that grant access, expose resources, revoke credentials, or weaken protections. Explain the impact and rollback or recovery in the second request.
- In the final handoff, report what changed, why, what was verified, and any remaining checks. Identify external settings and environments without exposing secrets.
- Keep investigation and responses concise. Before starting token-heavy work, agree on the scope with the project owner.
- Keep durable decisions, configuration instructions, and feature references in this repository. Track work in GitHub Projects and keep team media and marketing files in the Iqra Google Drive workspace.
- When adding or refining backlog items, record the estimated effort on a 1–10 scale, the issue type, and relevant existing labels. Use [the status report format](CONTRIBUTING.md#status-reports) when the owner asks for status.

## Engineering and release

- Before moving a backlog issue to **In progress**, record its assignee (person or agent, such as Codex or Claude Code) and exact branch on the GitHub issue. Create a tracked [task handoff folder](docs/work-in-progress/README.md) and keep its status current.
- For each feature and each medium or larger issue, prepare the plan, subtasks, requirements, acceptance criteria, and verification steps before implementation. Include reproduction steps for bugs. Get the project owner's approval on the requirements and acceptance criteria.
- At the start of each task, gather unanswered questions about scope, behavior, design, and verification and ask the owner together. Include a mockup image or HTML prototype when it helps resolve a UI question. Once the answers settle the requirements and acceptance criteria, implement, push the feature branch, and share its deployed preview and test steps. Seek the owner's approval on critical backend and database decisions before provisioning or implementation.
- Start a fresh branch from up-to-date `develop` for each feature or independent issue. Use a dedicated Git worktree for every new feature, every medium or larger fix, and any other tasks running in parallel. Open a PR to `develop`. Before merging, check CI and current `develop`, resolve conflicts on the task branch, and flag any flows that need retesting. Record the tested commit and remaining checks in the PR.
- Push completed changes and merge their PR to `develop` once CI passes and conflicts are resolved. The owner reviews and tests the integrated Dev deployment. Move tracked work to **In review** and report the Dev version and what to test. Move it to **Pilot** after owner approval. Promote to `main` only on the owner's explicit request. After production verification, move it to **Done** and remove the merged task branch. See [the release process](docs/releasing.md).
- Promote the approved `develop` candidate's exact source tree and base version to `main`. A Dev APK shown as `1.11.20-dev` promotes to production `1.11.20`. Set the base version and release notes before Dev acceptance. If production reconciliation changes the candidate, retest and get approval for the updated candidate before promotion.
- Keep Angular feature code and adjacent unit tests in `app/src/app`; keep browser scenarios in `app/e2e`. Reuse the existing localization, tokens, data model, and platform adapters.
- Preserve offline operation, backward-compatible sync and backups, Arabic and RTL behavior, and native/web differences. Never use a real reader's books or credentials as fixtures.
- Use `npm ci` from `app/` when installing dependencies. Use focused local checks and rely on PR CI for the unit, production build, and Playwright suites. Use task previews for early feedback and prefer owner-run end-to-end acceptance on the deployed `develop` build. Record results and pending checks in the PR.
- Keep environment values in the [configuration layer](docs/operations.md) and credentials in platform secret stores. Never commit keys, tokens, keystores, or local generated output.
- Deploy the frontend through Cloudflare and build and publish Android through GitHub Actions. Keep future backend services in a separate organization repository and any future admin UI in this repository.
- Before completing implementation, update the feature index and relevant design or runbook when behavior, entry points, or verification change. Track work in the linked GitHub Project and user-facing changes under Unreleased.
