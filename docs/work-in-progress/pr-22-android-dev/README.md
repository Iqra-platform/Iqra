# Separate Android Dev app

- Assignee and branch — Codex, `codex/android-dev`
- Worktree — `G:/Projects/Iqra-android-dev`
- [PR #22](https://github.com/Iqra-platform/Iqra/pull/22)
- Snapshot — `6d5fc19`, implementation on the task branch.

## Requirements and decisions

Keep production and Iqra Dev installable together. Dev uses `io.github.ibrahimdiab1.iqra.dev`, its own signing key and Google OAuth configuration, and a `-dev` version suffix. Test both Google sign-ins and verify that a second Dev build updates the first Dev installation.

## Progress and verification

- [x] Add the Dev workflow and Android build variant. Entry points are `.github/workflows/android-dev.yml` and `app/android/app/build.gradle`. See `docs/operations.md` and `docs/setup-google.md` on the task branch.
- [x] Verify the published feature-branch APK package and signing certificate. The candidate is `1.11.1-dev`, build 1. [Download the feature-branch APK](https://github.com/Iqra-platform/Iqra/releases/download/android-dev-1.11.1-build.1/iqra-dev.apk).
- [ ] Verify side-by-side installation, sign-in in both apps, and repeat Dev installation on a device. Record the integrated Dev build when available.
