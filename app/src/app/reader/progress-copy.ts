/** Strings for reading progress. Lives with the reader so the eager copy.ts stays small. */
export const PROGRESS_COPY = {
  markChapter: 'Mark chapter read',
  unmarkChapter: 'Unmark chapter',
  chapterRead: (n: number) => `${n} % read`,
  finishedAutomatically: 'Book marked as finished.',
  chapterPct: (n: number) => `${n}%`,
  chaptersDone: (done: number, total: number) => `${done} of ${total} chapters done`,
} as const;
