import { buildChapter, quranFontUrl } from './chapter';

function body(markup: string): Element {
  const doc = new DOMParser().parseFromString(`<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="ar"><body>${markup}</body></html>`, 'application/xhtml+xml');
  return doc.getElementsByTagName('body')[0];
}

describe('EPUB chapter Quranic text', () => {
  it('sets a verse quoted between ornate parentheses in its own Quran span, keeping the text unchanged', () => {
    const text = 'قال تعالى: ﴿إِنَّ مَعَ ٱلۡعُسۡرِ يُسۡرٗا﴾ وهذا وعد.';
    const { main } = buildChapter(body(`<p>${text}</p>`), 'OEBPS/a.xhtml', 'ar');
    const spans = main.querySelectorAll('span.quran');
    expect(spans.length).toBe(1);
    expect(spans[0].textContent).toBe('﴿إِنَّ مَعَ ٱلۡعُسۡرِ يُسۡرٗا﴾');
    expect(main.querySelector('p')!.classList.contains('quran')).toBe(false);
    expect(main.textContent).toContain(text);
  });

  it('sets a whole element in the Quran font when its text carries Quranic annotation signs', () => {
    const { main } = buildChapter(body('<p>ذَٰلِكَ ٱلۡكِتَٰبُ لَا رَيۡبَۛ فِيهِۛ</p><p>نص عادي بلا علامات.</p>'), 'OEBPS/a.xhtml', 'ar');
    const [verse, prose] = main.querySelectorAll('p');
    expect(verse.classList.contains('quran')).toBe(true);
    expect(prose.classList.contains('quran')).toBe(false);
  });

  it('wraps Quranic text that sits directly in the body', () => {
    const { main } = buildChapter(body('ذَٰلِكَ ٱلۡكِتَٰبُ لَا رَيۡبَۛ'), 'OEBPS/a.xhtml', 'ar');
    expect(main.querySelector(':scope > span.quran')?.textContent).toBe('ذَٰلِكَ ٱلۡكِتَٰبُ لَا رَيۡبَۛ');
    expect(main.classList.contains('quran')).toBe(false);
  });

  it('leaves ordinary Arabic and English untouched', () => {
    const { main } = buildChapter(body('<p>مُحَمَّدٌ رسولُ الله، and English text (with brackets).</p>'), 'OEBPS/a.xhtml', 'ar');
    expect(main.querySelector('.quran')).toBeNull();
  });

  it('serves the Quran font from the app assets', () => {
    expect(quranFontUrl()).toMatch(/\/assets\/fonts\/amiri-quran-arabic-400-normal\.woff2$/);
  });
});
