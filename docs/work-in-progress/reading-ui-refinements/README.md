# Reading app refinements

Branch `codex/reading-app-polish`.

## Accepted scope

- Give first-time Notes and Review a short heading and a next step in Arabic and English. Keep the Library illustration, headline, and primary action with one line of supporting copy.
- Show Google Drive between device files and book sources. Use the configured web picker when available. Android uses the system file picker, which exposes Drive if its provider is installed. On web without Picker configuration, open Drive for manual download.
- Show one filtered list of book sources with price on each source. Keep the compatibility note on Google Play Books. Verify additional official sources.
- Put the reading session summary switch in Reading preferences. Continue resolving the old Settings link.
- For reading reminders, use a day-selection sheet, keep the time control, remove the next-reminder label, and shorten Android notification copy. Preserve existing Calendar schedules and permissions.

Verify the empty states, Add sheet order, book source filters and RTL, Settings search and persisted switch, and the reminder schedule in CI. Validate actual Drive selection and Android notification delivery on a test device.

## Separate review reminder

The owner approved Android-only Review reminders with independent days, time, and enable switch. Keep the schedule on this device and schedule only times at or after the next card is due. Rebuild when the Review schedule or cards change. Tap the notification to open Review. Verify that turning off either schedule preserves the other and that existing reading schedules still work after updating.

## Archive investigation

Delete everywhere tombstones the book, annotations, reading positions, read marks, and linked imported data. It queues the managed file and cover for Drive deletion and removes the device copy after Undo expires. Reading sessions remain. The badge board recomputes progress, excludes deleted books and annotations, and can therefore remove book- and annotation-based badges while retaining some time and activity badges.

Proposed model is to keep the book's existing ID and reading history in an archived record, remove it from the Library and Continue reading, and allow a separate confirmed removal of its Iqra-managed PDF or EPUB from Drive. Display the file's availability clearly and let the reader reattach a matching file to the same record. Keep local removal, freeing Drive space, and permanent history deletion as explicit actions. The archived record should continue to count for badges and stats.

Reproduce with a synthetic finished book and eligible badge. Compare Remove download, Delete everywhere, and the planned archive behavior. Before implementing, agree on reattachment, notes and review behavior without the file, syncing older clients, and backup/restore. Reconcile queued uploads and deletes so an offline archive cannot restore a deleted file or create a duplicate book. Previously deleted files require a backup or an existing copy for recovery.
