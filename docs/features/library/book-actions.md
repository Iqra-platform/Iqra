# Book actions

**Status:** Live · **Mega feature:** [Library](README.md)

Open Book actions from a Library book’s ⋯ button, long press, or right-click. Edit book info opens title, author, status, category, and genre controls. Add review opens the rating and review editor. The label becomes Edit review after either field is saved and returns to Add review when both are cleared. Each editor saves its own fields. View reading stats opens the existing per-book statistics. Remove book opens the existing confirmation flow.

Add to favorites and Remove from favorites update the optional book record field without changing its categories. An absent flag is treated as unfavorited. The normal book update path writes locally, queues sync, and includes the flag in backups. The existing whole-record merge applies in case of a sync conflict.

## Genre

A book has one optional genre from the existing list. It can be edited in Edit book info or selected in the finished-book prompt. In Edit book info, the genre chips scroll horizontally together in two rows, as in the Filter sheet. The stored subject field and identifiers in backups and sync remain compatible with older data. Stats and badge rules use the same values.

## Verification

- Open each action from the Library and exercise the removal confirmation, including canceling it.
- Save a rating or review, edit the book’s information, and confirm the saved review still opens. Clear both review fields and reopen the menu.
- Add and remove a favorite offline. After syncing or restoring a backup, verify Favorites only returns the expected books.

See [book details tests](../../../app/src/app/books/details/book-details.sheet.spec.ts) and [Library browser tests](../../../app/e2e/library.spec.ts).
