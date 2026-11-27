import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ImportService } from '../../books/import/import.service';
import { appLanguage, translate } from '../../core/app-language';
import { DB } from '../../core/db';
import type { Book, ReadingImportEntry, ReadingImportSource } from '../../core/models';
import { Repo } from '../../core/repo';
import { BackLinkDirective } from '../../ui/back-link.directive';
import { COPY } from '../../ui/copy';
import { ReadingImportError, readReaderExport } from './formats';
import { suggestBook } from './match';
import { readingImportSources } from './reading-import-copy';
import { canRepairEmbeddedHighlight, emptyCounts, groupItems, identifyEntries, ReadingImportService, type ImportCounts, type ImportReport, type ImportSelection } from './reading-import.service';

@Component({
  selector: 'iqra-reading-import-page',
  imports: [BackLinkDirective, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reading-import.page.html',
  styleUrl: './reading-import.page.css',
})
export class ReadingImportPage {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly importer = inject(ReadingImportService);
  private readonly bookImporter = inject(ImportService);
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap);
  private readonly abort = new AbortController();
  private readonly pdfs = new Map<string, File>();
  private readonly library = this.repo.live(() => this.db.books.filter((book) => !book.deleted).sortBy('title'));
  private readonly saved = this.repo.live(() => this.db.readingImports.filter((row) => !row.deleted && !row.annotationId && !row.bookId).toArray());

  protected readonly t = translate;
  protected readonly title = COPY.import.readingData;
  protected readonly sources = readingImportSources;
  protected readonly source = signal<ReadingImportSource>('kindle');
  protected readonly sourceOptions = Object.keys(readingImportSources) as ReadingImportSource[];
  protected readonly busy = signal<'read' | 'verify' | 'save' | undefined>(undefined);
  protected readonly error = signal('');
  protected readonly report = signal<ImportReport | undefined>(undefined);
  protected readonly reportedGroups = signal<ImportSelection[]>([]);
  protected readonly selections = signal<ImportSelection[]>([]);
  protected readonly invalid = signal(0);
  protected readonly books = computed(() => this.library() ?? []);
  protected readonly savedId = computed(() => this.params()?.get('link'));
  protected readonly savedGroups = computed(() => groupItems((this.saved() ?? []).filter((item) => item.id === this.savedId())));
  private readonly overrides = signal(new Map<string, ImportSelection>());
  private readonly alreadyImported = signal(new Set<string>());
  protected readonly groups = computed(() => {
    const current = this.savedId() ? this.savedGroups() : this.selections();
    return current.map((group) => this.overrides().get(group.key) ?? group);
  });
  protected readonly savedLoaded = computed(() => this.saved() !== undefined);
  protected readonly preview = computed(() => {
    const counts = emptyCounts();
    counts.skipped = this.invalid();
    const seen = new Set(this.alreadyImported());
    for (const group of this.groups()) {
      for (const item of group.items) {
        if (seen.has(item.id)) counts.duplicates++;
        else if (group.verified?.has(item.id)) counts.linked++;
        else if (group.keepUnlinked) counts.unlinked++;
        else counts.skipped++;
        seen.add(item.id);
      }
    }
    return counts;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.abort.abort());
  }

  protected sourceChanged(event: Event): void {
    this.source.set((event.target as HTMLSelectElement).value as ReadingImportSource);
    this.reset();
  }

  protected reset(): void {
    this.selections.set([]);
    this.overrides.set(new Map());
    this.alreadyImported.set(new Set());
    this.report.set(undefined);
    this.reportedGroups.set([]);
    this.invalid.set(0);
    this.error.set('');
    this.pdfs.clear();
  }

  protected suggested(group: ImportSelection): Book | undefined {
    return suggestBook(group.items[0], this.books());
  }

  protected hasPdf(group: ImportSelection): boolean {
    return this.pdfs.has(group.items[0].sourceBook);
  }

  protected summary(counts: ImportCounts): string {
    const number = (n: number) => n.toLocaleString(appLanguage);
    const { linked, unlinked, skipped } = counts;
    const skippedCount = skipped + counts.duplicates;
    return translate(
      number(linked) + ' linked · ' + number(unlinked) + ' kept unlinked · ' + number(skippedCount) + ' skipped',
      number(linked) + ' مرتبطة · ' + number(unlinked) + ' محفوظة دون ربط · ' + number(skippedCount) + ' متخطّاة',
    );
  }

  protected async read(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length || this.busy()) return;
    this.reset();
    this.busy.set('read');
    try {
      const entries: ReadingImportEntry[] = [];
      let skipped = 0;
      let unreadable = 0;
      const source = this.source();
      const pdf = source === 'pdf' ? await import('./annotated-pdf') : undefined;
      for (const file of files) {
        try {
          const result = pdf ? await pdf.readAnnotatedPdf(file)
            : await readReaderExport(file, source === 'kindle' ? 'kindle' : 'play-books');
          if (entries.length + result.entries.length > 10_000) throw new ReadingImportError('size');
          entries.push(...result.entries);
          skipped += result.skipped;
          if (pdf && result.entries.length) this.pdfs.set(result.entries[0].sourceBook, file);
        } catch (error) {
          if (files.length === 1 || (error instanceof ReadingImportError && error.reason === 'size')) throw error;
          unreadable++;
        }
        this.abort.signal.throwIfAborted();
      }
      this.invalid.set(skipped + unreadable);
      const items = await identifyEntries(entries);
      const ids = items.map(({ id }) => id);
      const [saved, annotations] = await Promise.all([this.db.readingImports.bulkGet(ids), this.db.annotations.bulkGet(ids)]);
      const groups = groupItems(items);
      const books = await this.db.books.filter((book) => !book.deleted).toArray();
      for (const group of groups) {
        const hash = group.items[0].sha256;
        const sameFile = hash && books.find((book) => book.sha256 === hash);
        if (sameFile) {
          group.bookId = sameFile.id;
          group.verified = await this.importer.verify(group.items, sameFile, this.abort.signal);
        }
      }
      const verified = new Map(groups.flatMap((group) => [...(group.verified ?? [])]));
      this.alreadyImported.set(new Set(ids.filter((id, index) => {
        const annotation = annotations[index];
        if (annotation && verified.get(id)?.book.id === annotation.bookId && canRepairEmbeddedHighlight(annotation, items[index])) return false;
        return !!(saved[index] || annotation);
      })));
      this.selections.set(groups);
      if (!groups.length) {
        this.error.set(translate('No supported notes, highlights or bookmarks were found in these files.', 'لم يُعثر على ملاحظات أو تمييزات أو إشارات مرجعية مدعومة في هذه الملفات.'));
      }
    } catch (error) {
      this.error.set(error instanceof ReadingImportError && error.reason === 'size'
        ? translate('This export is too large. Try a smaller export.', 'ملف التصدير كبير جدًا. جرّب ملفًا أصغر.')
        : translate('This file could not be read for the selected source.', 'تعذّرت قراءة الملف للمصدر المحدد.'));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected keep(group: ImportSelection, event: Event): void {
    this.update({ ...group, keepUnlinked: (event.target as HTMLSelectElement).value === 'keep' });
  }

  protected async choose(group: ImportSelection, event: Event): Promise<void> {
    const bookId = (event.target as HTMLSelectElement).value;
    const book = this.books().find((candidate) => candidate.id === bookId);
    if (book) await this.verify(group, book);
    else this.update({ ...group, bookId: undefined, verified: undefined });
  }

  protected async add(group: ImportSelection, event?: Event): Promise<void> {
    const input = event?.target as HTMLInputElement | undefined;
    const embedded = this.pdfs.get(group.items[0].sourceBook);
    const file = input?.files?.[0] ?? embedded;
    if (input) input.value = '';
    if (!file || this.busy()) return;
    this.busy.set('verify');
    this.error.set('');
    try {
      const id = await this.bookImporter.importForReading(file);
      const book = id ? await this.db.books.get(id) : undefined;
      if (!book) throw new Error('Book import failed');
      await this.verify(group, book);
    } catch {
      this.error.set(translate('Iqra could not add this book. You can keep the items without linking them.', 'تعذّرت إضافة الكتاب إلى اقرأ. يمكنك الاحتفاظ بالعناصر دون ربطها.'));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected async confirm(): Promise<void> {
    if (this.busy() || !this.groups().length) return;
    this.busy.set('save');
    this.error.set('');
    try {
      const groups = this.groups();
      this.report.set(await this.importer.save(groups, this.invalid(), !!this.savedId(), this.abort.signal));
      this.reportedGroups.set(groups);
    } catch {
      this.error.set(translate('The import could not be saved. Try again.', 'تعذّر حفظ الاستيراد. حاول مجددًا.'));
    } finally {
      this.busy.set(undefined);
    }
  }

  private update(group: ImportSelection): void {
    this.overrides.update((values) => new Map(values).set(group.key, group));
  }

  protected async verify(group: ImportSelection, book: Book): Promise<void> {
    this.busy.set('verify');
    this.error.set('');
    this.update({ ...group, bookId: book.id, verified: undefined });
    try {
      const verified = await this.importer.verify(group.items, book, this.abort.signal);
      this.update({ ...group, bookId: book.id, verified });
    } catch {
      this.error.set(translate('This book could not be checked. Try downloading it in Iqra, or keep the items unlinked.', 'تعذّر التحقق من الكتاب. جرّب تنزيله في اقرأ أو احتفظ بالعناصر دون ربطها.'));
    } finally {
      this.busy.set(undefined);
    }
  }
}
