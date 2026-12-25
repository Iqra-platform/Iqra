import { applyReadingOrder, calibrateTextLayerSpans, measureSelectionRange, mergeLineRects, selectedLayerText, tagSpans, textLayerSource } from './text-layer';

function span(text: string): HTMLElement {
  const s = document.createElement('span');
  s.textContent = text;
  return s;
}

describe('textLayerSource', () => {
  const item = (str: string, extra: object = {}) => ({ str, transform: [1, 0, 0, 1, 0, 0], width: 1, height: 1, fontName: 'f', dir: 'rtl', ...extra });

  it('leaves out the space-only items and says which items it kept', () => {
    const content = { items: [item('كلمة'), item(' '), item('أخرى'), item('  '), item('ثالثة')], styles: {}, lang: null };
    const out = textLayerSource(content);
    expect(out.content.items.map((i) => i.str)).toEqual(['كلمة', 'أخرى', 'ثالثة']);
    expect(out.kept).toEqual([0, 2, 4]);
  });

  it('keeps an item that only ends a line (it carries the line break) and every item with letters', () => {
    const content = { items: [item('a'), item(' ', { hasEOL: true }), item(''), item('', { hasEOL: true }), item('b')], styles: {}, lang: 'ar' };
    const out = textLayerSource(content);
    expect(out.kept).toEqual([0, 1, 2, 3, 4]);
    expect(out.content.lang).toBe('ar');
  });

  it('passes the styles along untouched', () => {
    const styles = { f: { fontFamily: 'sans-serif', ascent: 1, descent: 0, vertical: false } };
    expect(textLayerSource({ items: [item('x')], styles, lang: null }).content.styles).toBe(styles);
  });
});

describe('tagSpans', () => {
  it('tags each span with the pdf.js item index it shows', () => {
    const spans = [span('A'), span('B'), span('C')];
    tagSpans(spans, [0, 2, 5]);
    expect(spans.map((s) => s.dataset['item'])).toEqual(['0', '2', '5']);
  });

  it('never throws when there are more spans than kept items', () => {
    const spans = [span('A'), span('B')];
    expect(() => tagSpans(spans, [3])).not.toThrow();
    expect(spans.map((s) => s.dataset['item'])).toEqual(['3', undefined]);
  });
});

describe('applyReadingOrder', () => {
  /** A layer of spans tagged with their pdf.js item index, with a <br> after the span at `brAfter`. */
  function layer(texts: string[], brAfter: number[] = []) {
    const container = document.createElement('div');
    const spans = texts.map((t, i) => {
      const s = span(t);
      s.dataset['item'] = String(i);
      container.append(s);
      if (brAfter.includes(i)) container.append(document.createElement('br'));
      return s;
    });
    return { container, spans };
  }
  const shown = (c: HTMLElement) => Array.from(c.children).map((e) => (e.tagName === 'BR' ? '|' : `${e.textContent}#${(e as HTMLElement).dataset['item']}`));

  it('moves the spans of a reordered line into reading order and renumbers them', () => {
    const { container, spans } = layer(['w3', ' ', 'w2', ' ', 'w1'], [4]);
    applyReadingOrder(container, spans, [4, 3, 2, 1, 0]);
    expect(shown(container)).toEqual(['w1#0', ' #1', 'w2#2', ' #3', 'w3#4', '|']);
  });

  it('keeps each line break after its own line', () => {
    const { container, spans } = layer(['a', 'b', 'c', 'd'], [1, 3]);
    applyReadingOrder(container, spans, [1, 0, 3, 2]);
    expect(shown(container)).toEqual(['b#0', 'a#1', '|', 'd#2', 'c#3', '|']);
  });

  it('skips the empty items a layer has no span for', () => {
    const { container, spans } = layer(['x', 'y']);
    spans[0].dataset['item'] = '0';
    spans[1].dataset['item'] = '2';
    applyReadingOrder(container, spans, [2, 1, 0]);
    expect(shown(container)).toEqual(['y#0', 'x#2']);
  });

  it('does nothing for the identity order', () => {
    const { container, spans } = layer(['a', 'b'], [1]);
    const before = Array.from(container.children);
    applyReadingOrder(container, spans, [0, 1]);
    expect(Array.from(container.children)).toEqual(before);
    expect(shown(container)).toEqual(['a#0', 'b#1', '|']);
  });

  it('renumbers but leaves the DOM alone when the layer has wrapper elements', () => {
    const container = document.createElement('div');
    const wrap = document.createElement('div');
    const a = span('a');
    const b = span('b');
    a.dataset['item'] = '0';
    b.dataset['item'] = '1';
    wrap.append(a, b);
    container.append(wrap);
    applyReadingOrder(container, [a, b], [1, 0]);
    expect([a.dataset['item'], b.dataset['item']]).toEqual(['1', '0']);
    expect(Array.from(wrap.children)).toEqual([a, b]);
  });
});

describe('selectedLayerText', () => {
  function layer(words: string[]) {
    const root = document.createElement('div');
    words.forEach((w, i) => {
      const s = span(w);
      s.dataset['item'] = String(i * 2);
      root.append(s);
    });
    document.body.append(root);
    return root;
  }

  it('joins the selected words with one space, as the layer has no span for the gap', () => {
    const root = layer(['alpha', 'beta', 'gamma', 'delta']);
    const spans = root.querySelectorAll('span');
    const range = document.createRange();
    range.setStart(spans[0].firstChild!, 2);
    range.setEnd(spans[2].firstChild!, 3);
    expect(selectedLayerText(root, range)).toBe('pha beta gam');
    root.remove();
  });

  it('is empty for a collapsed selection', () => {
    const root = layer(['alpha', 'beta']);
    const range = document.createRange();
    range.setStart(root.querySelector('span')!.firstChild!, 1);
    range.collapse(true);
    expect(selectedLayerText(root, range)).toBe('');
    root.remove();
  });
});

describe('mergeLineRects', () => {
  it('merges overlapping words and small word gaps on the same line without merging separate lines or column gutters', () => {
    const merged = mergeLineRects([
      { x: 0.50, y: 0.10, w: 0.10, h: 0.02 },
      { x: 0.59, y: 0.102, w: 0.10, h: 0.02 }, // overlapping Arabic run
      { x: 0.70, y: 0.10, w: 0.08, h: 0.02 }, // small word space
      { x: 0.10, y: 0.10, w: 0.15, h: 0.02 }, // separate left column across gutter
      { x: 0.50, y: 0.14, w: 0.28, h: 0.02 }, // next line
    ]);
    expect(merged).toHaveLength(3);
    expect(merged[0]).toEqual({ x: 0.10, y: 0.10, w: 0.15, h: 0.02 });
    expect(merged[1].x).toBeCloseTo(0.50, 4);
    expect(merged[1].w).toBeCloseTo(0.28, 4);
    expect(merged[2]).toEqual({ x: 0.50, y: 0.14, w: 0.28, h: 0.02 });
  });
});

describe('calibrateTextLayerSpans', () => {
  it('corrects an overshooting upright span scale-x without touching accurate or rotated spans', () => {
    const container = document.createElement('div');
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 700));
    const over = span('عربي');
    over.dataset['item'] = '0';
    over.style.setProperty('--scale-x', '1');
    vi.spyOn(over, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 120, 14));
    const good = span('ok');
    good.dataset['item'] = '1';
    good.style.setProperty('--scale-x', '1');
    vi.spyOn(good, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 50, 14));
    const rotated = span('rot');
    rotated.dataset['item'] = '2';
    rotated.style.setProperty('--scale-x', '1');
    vi.spyOn(rotated, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 120, 14));
    container.append(over, good, rotated);

    calibrateTextLayerSpans(
      container,
      [
        { str: 'عربي', transform: [10, 0, 0, 10, 0, 0], width: 100, height: 10 },
        { str: 'ok', transform: [10, 0, 0, 10, 0, 0], width: 50, height: 10 },
        { str: 'rot', transform: [0, 10, -10, 0, 0, 0], width: 50, height: 10 },
      ],
      500,
      500,
      0,
    );
    expect(parseFloat(over.style.getPropertyValue('--scale-x'))).toBeCloseTo(100 / 120, 3);
    expect(parseFloat(good.style.getPropertyValue('--scale-x'))).toBe(1);
    expect(parseFloat(rotated.style.getPropertyValue('--scale-x'))).toBe(1);
  });
});

describe('measureSelectionRange', () => {
  it('merges adjacent Arabic word spans into a single smooth ribbon and respects partial offsets', () => {
    const layer = document.createElement('div');
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));
    const s1 = span('القراءة');
    s1.dataset['item'] = '0';
    const s2 = span('غذاء');
    s2.dataset['item'] = '1';
    layer.append(s1, s2);
    document.body.append(layer);
    const range = document.createRange();
    range.setStart(s1.firstChild!, 2);
    range.setEnd(s2.firstChild!, 3);
    const origGetClientRects = Range.prototype.getClientRects;
    Range.prototype.getClientRects = function () {
      const text = this.toString();
      if (text === 'قراءة') return [new DOMRect(200, 60, 80, 14)] as unknown as DOMRectList;
      if (text === 'غذا') return [new DOMRect(120, 61, 78, 14)] as unknown as DOMRectList;
      return [] as unknown as DOMRectList;
    };
    try {
      const rects = measureSelectionRange(layer, range);
      expect(rects).toHaveLength(1);
      expect(rects[0].x).toBeCloseTo(120 / 400, 3);
      expect(rects[0].w).toBeCloseTo(160 / 400, 3);
    } finally {
      Range.prototype.getClientRects = origGetClientRects;
      layer.remove();
    }
  });
});
