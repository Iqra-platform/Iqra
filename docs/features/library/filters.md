# Library filters

**Status:** Live · **Mega feature:** [Library](README.md)

The Filter sheet offers genres in use, tags, minimum rating, Downloaded only, and Favorites only, in that order. Results also respect the active category and status selections. Marking a book as a favorite leaves its categories intact.

Show books applies the draft and saves it locally. Closing the sheet discards the draft. Reset clears the draft, and Show books applies that reset. The Filter button badge counts active criteria groups. Existing saved genre and favorite selections continue to load. An old author filter is ignored.

Verify that Favorites only appears last and can narrow the results of a genre filter. Close the sheet without applying to check that the previous selection stays active.

See [library tests](../../../app/src/app/pages/library/library.page.spec.ts) and [filter browser tests](../../../app/e2e/categories.spec.ts).
