import { BOOK_SOURCES, filterSources, groupSources } from './book-sources';

describe('book sources', () => {
  it('lists only https official links with complete bilingual copy', () => {
    const ids = new Set<string>();
    for (const source of BOOK_SOURCES) {
      expect(source.url).toMatch(/^https:\/\//);
      expect(source.name.en && source.name.ar && source.description.en && source.description.ar).toBeTruthy();
      expect(source.languages.length).toBeGreaterThan(0);
      expect(source.formats.length).toBeGreaterThan(0);
      expect(source.verified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ids.has(source.id)).toBe(false);
      ids.add(source.id);
    }
  });

  it('offers free Arabic and English sources', () => {
    expect(filterSources(BOOK_SOURCES, 'ar', 'free').length).toBeGreaterThan(0);
    expect(filterSources(BOOK_SOURCES, 'en', 'free').length).toBeGreaterThan(0);
  });

  it('filters by book language and counts free-and-paid sources under both price filters', () => {
    const sample = [
      { ...BOOK_SOURCES[0], id: 'a', languages: ['ar'], price: 'free' },
      { ...BOOK_SOURCES[0], id: 'b', languages: ['ar', 'en'], price: 'both' },
      { ...BOOK_SOURCES[0], id: 'c', languages: ['en'], price: 'paid' },
    ] as const;
    expect(filterSources(sample, 'ar', 'all').map((s) => s.id)).toEqual(['a', 'b']);
    expect(filterSources(sample, 'ar', 'free').map((s) => s.id)).toEqual(['a', 'b']);
    expect(filterSources(sample, 'ar', 'paid').map((s) => s.id)).toEqual(['b']);
    expect(filterSources(sample, 'en', 'paid').map((s) => s.id)).toEqual(['b', 'c']);
  });

  it('groups free, then free-and-paid, then paid, dropping empty groups', () => {
    const groups = groupSources(filterSources(BOOK_SOURCES, 'ar', 'all'));
    expect(groups.map((g) => g.price)).toEqual(['free', 'both']);
  });
});
