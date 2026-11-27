import type { Annotation } from '../core/models';

export function annotationQuote(annotation: Annotation): string {
  return annotation.text?.quote ?? (annotation.epub && 'quote' in annotation.epub ? annotation.epub.quote : annotation.importedQuote ?? '');
}
