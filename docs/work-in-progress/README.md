# Work in progress

Create a tracked folder for each task when work starts. Use `<issue-number>-<short-name>/` or `pr-<number>-<short-name>/` for work tracked by a PR. Keep the folder in the task branch and link its branch version from the issue or PR so another chat or agent can find it before integration.

Start with the [task template](_template/README.md). A single README is enough for a small task. For longer work, add separate requirements, implementation plans, or mockups and link them from the task README. Commit handoff updates with the work they describe, especially before switching agents or chats. Keep credentials, reader data, and local build output out of the folder.

When resuming, read the issue, PR and task README. Confirm the latest branch and commit, check for local edits, and use the existing task worktree if available. Update the issue and README when ownership or the branch changes. Use the GitHub Assignees field for a human account when applicable and name the working agent in the issue body if an agent owns the task.

Once a task is implemented, update the [feature index](../features.md) with the relevant entry points and tests, and update the design or operational docs where behavior changed. After integration, record test results, versions, and merge links in the issue or PR so the accepted source tree stays fixed through promotion. Bring the handoff up to date on `develop` in the next documentation update after production ships. Keep durable guidance in the relevant product or engineering docs.
