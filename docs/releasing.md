# Releases and promotion

The version in `app/package.json` and its lockfile is canonical. The migration starts from Iqra **1.11.1**.

1. For each feature or fix PR, give the owner the deployed branch preview, change summary, acceptance checks and edge cases. Ask first if verification needs web access. Record CI and owner verification in the PR and merge to `develop` only after owner approval. Track scope and acceptance criteria in the [Iqra Planning Dashboard](https://github.com/orgs/Iqra-platform/projects/1).
2. For a release, update the version with `npm version <version> --no-git-tag-version` from `app/`. Move the relevant changelog items from **Unreleased** into a dated version section.
3. Open a PR from `develop` to `main`. Wait for CI and verify that the protected Cloudflare `develop` preview is serving the candidate commit. Run acceptance testing there and record the tested commit and results in the PR.
4. Wait for explicit owner authorization to merge to `main`. Merge with a merge commit to preserve promotion history, then verify the Cloudflare production deploy. If `develop` advances or merging `main` would change the candidate tree, test the updated candidate on the `develop` preview before merging the PR.
5. Tag the verified production commit as `v<version>` and push the tag when Android distribution is ready. Confirm the signed APK, checksum, private release, and public manifest. See [operations](operations.md).
6. Close release work after production verification. For urgent fixes, branch from `main`, get explicit authorization before merging to `main`, and merge the fix back into `develop` after owner approval.

When branches run in parallel, check each PR against current `develop` before merging. Resolve conflicts on the feature or fix branch. Review the integrated diff and rerun affected checks. If the accepted behavior could change, tell the owner which flows are affected, provide the updated branch preview and tested commit, and wait for focused retest approval.

Use semantic versions for each new release. Keep the current version until there is a release candidate. If GitHub cannot enforce branch protection for the private repo, check CI and approvals before merging.
