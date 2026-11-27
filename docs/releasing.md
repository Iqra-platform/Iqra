# Releases and promotion

The version in `app/package.json` and its lockfile is canonical. The migration starts from Iqra **1.11.1**.

1. Merge feature PRs into `develop`. Check examples, acceptance criteria, and verification in the [roadmap](https://github.com/orgs/Iqra-eReader/projects/1).
2. For a release, update the version with `npm version <version> --no-git-tag-version` from `app/`. Move the relevant changelog items from **Unreleased** into a dated version section.
3. Open a PR from `develop` to `pilot`. Merge with a merge commit to preserve promotion history. Wait for CI and test the protected Cloudflare pilot, then record the tested commit in the PR.
4. Open a PR from `pilot` to `main`. Promote the tested tree and verify the Cloudflare production deploy. If the candidate changes during review, retest on pilot.
5. Tag the verified production commit as `v<version>` and push the tag when Android distribution is ready. Confirm the signed APK, checksum, private release, and public manifest. See [operations](operations.md).
6. Close release work after production verification. For urgent fixes, branch from `main` and merge the fix back into both `pilot` and `develop`.

Use semantic versions for each new release. Keep the current version until there is a release candidate. If GitHub cannot enforce branch protection for the private repo, check CI and approvals before merging.
