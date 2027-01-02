import { describe, expect, it } from 'vitest';
import { EpubPublication } from '../epub/publication';
import { buildWelcomeBookFile } from './welcome-book';

describe('buildWelcomeBookFile', () => {
  it.each([
    ['ar', 'rtl', 'iqra-welcome-guide-ar.epub'],
    ['en', 'ltr', 'iqra-welcome-guide-en.epub'],
  ] as const)('builds a valid 3-page EPUB 3 welcome guide for %s', async (lang, dir, fileName) => {
    const file = await buildWelcomeBookFile(lang);
    expect(file.name).toBe(fileName);
    expect(file.type).toBe('application/epub+zip');

    const pub = await EpubPublication.open(file);
    try {
      expect(pub.direction).toBe(dir);
      expect(pub.language).toBe(lang);
      expect(pub.spine).toHaveLength(3);
      expect(pub.outline()).toHaveLength(3);
      for (const item of pub.spine) {
        const doc = await pub.section(item.path);
        expect(doc.querySelector('h1')?.textContent?.trim().length).toBeGreaterThan(0);
      }
    } finally {
      await pub.close();
    }
  });
});
