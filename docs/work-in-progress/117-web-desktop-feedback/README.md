# Desktop web: owner feedback round

- Issue [#117](https://github.com/Iqra-platform/Iqra/issues/117), a follow-up to [#111](https://github.com/Iqra-platform/Iqra/issues/111). The PR to `develop` is linked from the issue.
- Assignee: Claude Code. Branch `claude/web-desktop-feedback`, from `develop` at `2053ab9`.
- Worktree: `G:/Projects/Iqra/.claude/worktrees/web-desktop-redesign-b7ec8b`, the #111 worktree, reused after #114 merged.
- Stage: In progress. It moves to In review once merged to `develop`.

## Requirements

The owner's feedback on the v4 desktop layout came via the coordinating session on 2026-12-11. All 12 items are on [the issue](https://github.com/Iqra-platform/Iqra/issues/117). Unless an item says "all views", only the wide web layout changes; phone and RTL stay as they are.

Decisions taken here:

- **"Also reading" copy.** It becomes "Recently read" / "قرأتها مؤخرًا".
- **Genre.** Genre uses the existing optional `Book.subject` from the fixed subject list. No new data field. Books without a subject group as "No genre".
- **Settings.** Settings is pinned at the bottom of the sidebar and removed from the avatar menu. Privacy stays in the avatar menu.
- **Library book cards.** Covers fill the card on wide. The grid column is narrower (118–150 px), so the shelf keeps about the same number of books per row.
- **Note actions on wide.** Add to Review, Open in book and Edit keep text labels. Copy and Delete are icon buttons with names. Delete keeps its Undo toast, so it has no confirmation.
- **Two-line clamp.** The clamp uses CSS line-clamp, and the toggle shows only when the text really overflows (measured with ResizeObserver). Phone notes and Review keep the character preview.

The sign-out flake has two parts. When this page's own database connection is still closing, IndexedDB reports `blocked` for the delete. The wipe used to fail on that at once, which reloads to `/welcome` instead of the Library. It now waits up to 3 s for the delete to finish. The browser check now also waits up to 15 s, to cover the bounded sign-out flush.

## Subtasks

- [x] Library: compact hero, "Recently read", hover ⋯, cover fills the card.
- [x] Notes: multi-select Books with count and Clear, hover actions with Delete, two-line clamp.
- [x] Review: distinct group headings.
- [x] Stats: Other opens to its members, Book / Category / Genre switch, aligned legend (all layouts).
- [x] Settings pinned in the sidebar, removed from the avatar menu.
- [x] Sign-out wipe flake.
- [x] Docs: feature page, features index, changelog.
- [ ] PR CI green, then merge to `develop`.

## Verification

- **Unit, local.** These pass: stats, notes, library, review, profile, settings and ui, plus app (505 tests). The two `stats/heatmap.spec.ts` tests also fail on `develop` when run outside UTC. New specs: `stats/donut.component.spec.ts`, `ui/expandable-text.component.spec.ts`, `settings/clear-device.spec.ts` (blocked delete) and a genre case in `stats/distribution.spec.ts`.
- **Production build, local.** It passes. Its only warnings were already on `develop`.
- **Playwright.** CI only: browsers aren't installed locally.
