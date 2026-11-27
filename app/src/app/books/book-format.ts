export const PDF_MIME = 'application/pdf';
export const EPUB_MIME = 'application/epub+zip';
export const BOOK_MIME_TYPES = `${PDF_MIME},${EPUB_MIME}`;
export const BOOK_FILE_ACCEPT = `${BOOK_MIME_TYPES},.pdf,.epub`;
export const MAX_EPUB_BYTES = 150 * 1024 * 1024;

export function bookFileFormat(file: Pick<File, 'name' | 'type'>): 'pdf' | 'epub' | undefined {
  if (file.type === EPUB_MIME || /\.epub$/i.test(file.name)) return 'epub';
  if (file.type === PDF_MIME || /\.pdf$/i.test(file.name)) return 'pdf';
  return undefined;
}

// EPUB records use a separate sync namespace that released PDF-only clients ignore.
export const EPUB_ID_PREFIX = 'epub-';
