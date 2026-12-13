# Library filters

**Status:** Live · **Mega feature:** [Library](README.md)

The Filter sheet offers searchable author names from the current Library, Favorites only, genres in use, tags, minimum rating, and Downloaded only. Selecting multiple authors matches books by any selected author. With authors selected, the book must also meet the remaining criteria and the active category and status selections. Marking a book as a favorite leaves its categories intact.

Show books applies the draft and saves it locally. Closing the sheet discards the draft. Reset clears the draft, and Show books applies that reset. The Filter button badge counts active criteria groups. Existing saved genre selections continue to load.

Verify that an author can be found by typing, that two selected authors match either author, and that Favorites only can narrow those results further. Close the sheet without applying to check that the previous selection stays active.

See [library tests](../../../app/src/app/pages/library/library.page.spec.ts) and [filter browser tests](../../../app/e2e/categories.spec.ts).
