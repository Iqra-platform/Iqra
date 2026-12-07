# Reduce GitHub Actions minutes

Branch `codex/reduce-actions-minutes`. The owner approved the three changes below.

- Keep Verify app on pull requests into `develop` and `main`, and after pushes to `main`.
- Run the full Playwright suite in two shards.
- Run a debug APK for a pull request when the `android-apk` label is applied, or build it manually from a non-production branch. Preserve production and signed Dev workflows.

Verify the workflow event and job conditions, Playwright shard coverage, and the PR checks. After merge, verify that Cloudflare deploys the tested source and that Verify app has no run for the push to `develop`. Leave live debug, signed Dev, and production APK builds to their normal requested runs.
