import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { devicePrefKey } from '../core/device-prefs';
import { newId } from '../core/ids';
import { ReviewDailyLimitReached, ReviewService } from './review.service';

describe('ReviewService', () => {
  let db: IqraDb;
  let service: ReviewService;
  let now: number;
  const input = { text: ' Serendipity ', translation: 'صدفة', sourceLang: 'en' as const, bookId: 'b1', page: 3, context: 'A happy serendipity.' };

  beforeEach(() => {
    now = 1_000_000;
    localStorage.removeItem(devicePrefKey('reviewDailyLimit'));
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({ providers: [{ provide: DB, useValue: db }, { provide: CLOCK, useValue: { now: () => now } }] });
    service = TestBed.inject(ReviewService);
  });
  afterEach(async () => {
    localStorage.removeItem(devicePrefKey('reviewDailyLimit'));
    TestBed.resetTestingModule();
    await db.delete();
  });

  it('saves a trimmed item with a kind and a schedule due now', async () => {
    const { item, existed } = await service.add(input);
    expect(existed).toBe(false);
    expect(item).toMatchObject({ text: 'Serendipity', kind: 'word', translation: 'صدفة', bookId: 'b1', page: 3, createdAt: now });
    expect(item.srs).toMatchObject({ due: now, reps: 0, lapses: 0 });
    await vi.waitFor(() => expect(service.items()()?.map((r) => r.id)).toEqual([item.id]));
  });

  it('keeps one item per text and book and its schedule', async () => {
    const first = (await service.add(input)).item;
    await service.gradeItem(first.id, 'good');
    const again = await service.add({ ...input, text: 'serendipity', translation: 'حظ' });
    expect(again.existed).toBe(true);
    expect(again.item.id).toBe(first.id);
    expect(again.item.translation).toBe('حظ');
    expect(again.item.srs.reps).toBe(1);
    expect(await db.review.count()).toBe(1);
    // Another book may save the same word.
    expect((await service.add({ ...input, bookId: 'b2' })).existed).toBe(false);
  });

  it('soft-deletes and restores', async () => {
    const { item } = await service.add(input);
    const removed = await service.remove(item.id);
    expect(removed?.id).toBe(item.id);
    expect((await db.review.get(item.id))!.deleted).toBe(true);
    await vi.waitFor(() => expect(service.items()()).toEqual([]));
    expect(await service.remove(item.id)).toBeUndefined();
    await service.restore(removed!);
    expect((await db.review.get(item.id))!.deleted).toBeUndefined();
    await vi.waitFor(() => expect(service.items()()).toHaveLength(1));
  });

  it('snoozes a card forward by 2 days and restores its previous due timestamp on undo', async () => {
    const { item } = await service.add(input);
    const out = await service.snooze(item.id, 2);
    expect(out?.previousDue).toBe(now);
    expect(out?.item.srs.due).toBe(now + 2 * 86_400_000);
    await service.restoreDue(item.id, out!.previousDue);
    expect((await db.review.get(item.id))!.srs.due).toBe(now);
  });

  it('edits text and translation and re-derives the kind', async () => {
    const { item } = await service.add(input);
    const next = await service.update(item.id, { text: 'a happy accident', translation: 'x' });
    expect(next).toMatchObject({ text: 'a happy accident', kind: 'phrase', translation: 'x' });
  });

  it('grades an item and counts due items', async () => {
    const a = (await service.add(input)).item;
    await service.add({ ...input, text: 'other' });
    const due = TestBed.runInInjectionContext(() => service.dueCount());
    await vi.waitFor(() => expect(due()).toBe(2));
    const graded = await service.gradeItem(a.id, 'good');
    expect(graded!.srs).toMatchObject({ reps: 1, intervalDays: 1, due: now + 86_400_000 });
    await vi.waitFor(() => expect(due()).toBe(1));
  });

  it('shares the daily quota between concurrent grades and keeps deferred SRS intact', async () => {
    expect(service.dailyLimit()).toBe(30);
    service.setDailyLimit(0);
    expect(service.dailyLimit()).toBe(30);
    service.setDailyLimit(1);
    const first = (await service.add(input)).item;
    const second = (await service.add({ ...input, text: 'other' })).item;
    const due = service.dueCount();
    await vi.waitFor(() => expect(due()).toBe(1));
    const outcomes = await Promise.allSettled([service.gradeItem(first.id, 'good'), service.gradeItem(second.id, 'good')]);
    const rejected = outcomes.filter((entry) => entry.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ReviewDailyLimitReached);
    const deferred = outcomes[0].status === 'rejected' ? first : second;
    const graded = deferred === first ? second : first;
    expect(await db.review.get(deferred.id)).toEqual(deferred);
    await expect(service.gradeItem(graded.id, 'again')).resolves.toMatchObject({ id: graded.id });
    await service.remove(graded.id);
    await expect(service.gradeItem(deferred.id, 'good')).rejects.toBeInstanceOf(ReviewDailyLimitReached);
    now = new Date(1970, 0, 2).getTime();
    service.refreshClock();
    await expect(service.gradeItem(deferred.id, 'good')).resolves.toMatchObject({ id: deferred.id });
  });

  it("keeps today's used slots and setting across recreating the service", async () => {
    service.setDailyLimit(1);
    const first = (await service.add(input)).item;
    const deferred = (await service.add({ ...input, text: 'other' })).item;
    await service.gradeItem(first.id, 'good');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: DB, useValue: db }, { provide: CLOCK, useValue: { now: () => now } }] });
    service = TestBed.inject(ReviewService);
    expect(service.dailyLimit()).toBe(1);
    await vi.waitFor(() => expect(service.remainingToday()).toBe(0));
    await expect(service.gradeItem(deferred.id, 'good')).rejects.toBeInstanceOf(ReviewDailyLimitReached);
  });

  describe('highlights and notes', () => {
    const anchor = { page: 4, start: { item: 0, offset: 0 }, end: { item: 0, offset: 9 }, rects: [], quote: ' A quoted  line ' };
    const hl = { id: 'a1', bookId: 'b1', deviceId: 'd', updatedAt: 1, createdAt: 1, type: 'highlight' as const, page: 4, color: 'yellow' as const, text: anchor, tags: [] };

    it('adds a highlight linked to the annotation, due now, with no translation', async () => {
      const out = await service.addAnnotation(hl);
      expect(out!.existed).toBe(false);
      expect(out!.item).toMatchObject({ kind: 'highlight', text: 'A quoted line', translation: '', annotationId: 'a1', bookId: 'b1', page: 4, sourceLang: 'en' });
      expect(out!.item.srs.due).toBe(now);
      expect(out!.item.note).toBeUndefined();
    });

    it('adds a note with its body, and never twice for the same annotation', async () => {
      const note = { ...hl, id: 'n1', type: 'note' as const, body: ' Why? ' };
      const first = await service.addAnnotation(note);
      expect(first!.item).toMatchObject({ kind: 'note', note: 'Why?', annotationId: 'n1' });
      const again = await service.addAnnotation(note);
      expect(again!.existed).toBe(true);
      expect(again!.item.id).toBe(first!.item.id);
      expect(await db.review.count()).toBe(1);
      const ids = TestBed.runInInjectionContext(() => service.annotationIds());
      await vi.waitFor(() => expect([...ids()]).toEqual(['n1']));
    });

    it('editing the tags on a linked Review card updates the annotation without changing the quote', async () => {
      await db.annotations.put({ ...hl, tags: ['existing'] });
      const { item } = (await service.addAnnotation({ ...hl, tags: ['existing'] }))!;
      await service.updateTags(item, ['new-tag']);
      expect(await db.annotations.get(hl.id)).toMatchObject({ tags: ['new-tag'], text: anchor });
      expect(await db.review.get(item.id)).toMatchObject({ text: 'A quoted line' });
    });

    it('rejects an area with no rectangle and keeps a saved word separate from a highlight', async () => {
      expect(await service.addAnnotation({ ...hl, id: 'x', type: 'area', text: undefined })).toBeUndefined();
      await service.addAnnotation({ ...hl, id: 'h2', text: { ...anchor, quote: 'serendipity' } });
      await service.add(input);
      expect(await db.review.count()).toBe(2);
    });

    it('adds a rectangle as an area highlight for review', async () => {
      const area = { x: 0.1, y: 0.2, w: 0.5, h: 0.3 };
      const entry = await service.addAnnotation({ ...hl, id: 'area', type: 'area', text: undefined, rect: area });
      expect(entry?.item).toMatchObject({ area, kind: 'highlight', page: hl.page, annotationId: 'area' });
    });

    it('editing a highlight\u2019s text keeps its kind', async () => {
      const { item } = (await service.addAnnotation(hl))!;
      const next = await service.update(item.id, { text: 'one two three four five six' });
      expect(next!.kind).toBe('highlight');
    });
  });
});
