import { foldAt, foldPaper } from './page-curl';

describe('corner page fold', () => {
  it('keeps the spine fixed when the corner is dragged straight up or inward', () => {
    for (const fromRight of [true, false]) {
      const paper = foldPaper(400, 600, 600, fromRight);
      expect(foldAt(paper, { x: 0, y: -230 })).toBeNull();
      const result = foldAt(paper, { x: fromRight ? -125 : 125, y: -220 })!;
      const x = fromRight ? '0.00px' : '400.00px';
      expect(result.front).toContain(x + ' 0.00px');
      expect(result.front).toContain(x + ' 600.00px');
    }
  });

  it('uses the actual pickup height on the side rather than snapping it to a corner', () => {
    const delta = { x: -100, y: -35 };
    const grabByEdge = foldPaper(400, 600, 287, true);
    expect(grabByEdge.pickup).toEqual({ x: 400, y: 287 });
    expect(foldAt(grabByEdge, delta)?.back).not.toEqual(foldAt(foldPaper(400, 600, 600, true), delta)?.back);
  });
});
