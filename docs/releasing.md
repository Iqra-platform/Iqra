# Releases and promotion

The version in `app/package.json` and its lockfile is canonical. The migration starts from Iqra **1.11.1**.

1. Merge feature PRs into `develop`. Check examples, acceptance criteria, and verification in the [roadmap](https://github.com/orgs/Iqra-eReader/projects/1).
2. For a release, update the version with `npm version <version> --no-git-tag-version` from `app/`. Move the relevant changelog items from **Unreleased** into a dated version section.
3. Open a PR from `develop` to `main`. Wait for CI and verify that the protected Cloudflare `develop` preview is serving the candidate commit. Run acceptance testing there and record the tested commit and results in the PR.
4. Merge with a merge commit to preserve promotion history, then verify the Cloudflare production deploy. If `develop` advances or merging `main` would change the candidate tree, test the updated candidate on the `develop` preview before merging the PR.
5. Check that `v<version>` is unused before merging a version bump. If it already points at a different commit, choose a new production version and preserve the existing tag. Tag the verified production commit and push the tag when Android distribution is ready. Confirm the signed APK in the private GitHub release. Verify the public manifest and checksum when R2 distribution is configured. Dev APKs use a `-dev` display version and separate tags.
6. Close release work after production verification. For urgent fixes, branch from `main` and merge the fix back into `develop`.

Use semantic versions for each new release. Keep the current version until there is a release candidate. If GitHub cannot enforce branch protection for the private repo, check CI and approvals before merging.
