import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { DEVICE_ID, newId } from '../core/ids';
import type { Position } from '../core/models';
import { LiveSyncState } from '../sync/live-sync-state';
import { RemotePositionHintComponent } from './remote-position-hint.component';

let db: IqraDb;
let now: number;
beforeEach(() => {
  db = new IqraDb('iqra-test-' + newId());
  now = 1000;
  TestBed.configureTestingModule({ providers: [
    { provide: DB, useValue: db }, { provide: DEVICE_ID, useValue: 'local' }, { provide: CLOCK, useValue: { now: () => now } },
  ] });
});
afterEach(async () => { TestBed.resetTestingModule(); await db.delete(); });

const position = (overrides: Partial<Position> = {}): Position => ({ id: 'book:remote', bookId: 'book', deviceId: 'remote',
  page: 5, offset: 0, zoom: 1, view: 'page', updatedAt: 2000, deleted: false, ...overrides });

it('offers a new remote PDF page only on explicit Jump and remembers Dismiss', async () => {
  const f = TestBed.createComponent(RemotePositionHintComponent);
  f.componentRef.setInput('bookId', 'book');
  f.componentRef.setInput('page', 2);
  const jump = vi.fn();
  f.componentInstance.jump.subscribe(jump);
  TestBed.inject(LiveSyncState).mode.set('live');
  f.detectChanges();
  const read = () => { f.detectChanges(); return f.nativeElement.textContent; };
  await db.positions.put(position({ updatedAt: 500 }));
  expect(read()).not.toContain('Reached page');
  await db.positions.put(position());
  await vi.waitFor(() => expect(read()).toContain('Reached page 5 on another device'));
  expect(jump).not.toHaveBeenCalled();
  f.nativeElement.querySelectorAll('button')[1].click();
  expect(read()).not.toContain('Reached page');
  await db.positions.put(position({ page: 7, updatedAt: 3000 }));
  await vi.waitFor(() => expect(read()).toContain('Reached page 7 on another device'));
  f.nativeElement.querySelectorAll('button')[0].click();
  expect(jump).toHaveBeenCalledWith(expect.objectContaining({ page: 7 }));
  expect(read()).not.toContain('Reached page');
});

it('offers an EPUB offset within the same section and ignores a newer local change', async () => {
  const f = TestBed.createComponent(RemotePositionHintComponent);
  f.componentRef.setInput('bookId', 'book');
  f.componentRef.setInput('page', 2);
  f.componentRef.setInput('epub', true);
  f.componentRef.setInput('location', { version: 1, path: 'chapter.xhtml', offset: 10 });
  TestBed.inject(LiveSyncState).mode.set('live');
  f.detectChanges();
  const read = () => { f.detectChanges(); return f.nativeElement.textContent; };
  const remote = position({ page: 2, view: 'reflow', epub: { version: 1, path: 'chapter.xhtml', offset: 100 } });
  await db.positions.put(remote);
  await vi.waitFor(() => expect(read()).toContain('Reached section 2 on another device'));
  now = 3000;
  f.componentRef.setInput('location', { version: 1, path: 'chapter.xhtml', offset: 30 });
  expect(read()).not.toContain('Reached section');
});
