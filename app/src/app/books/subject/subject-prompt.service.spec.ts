import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { Book } from '../../core/models';
import { Repo } from '../../core/repo';
import { SubjectPromptService } from './subject-prompt.service';

const book = (over: Partial<Book> = {}): Book => ({ id: 'b1', status: 'finished', subject: undefined, ...over }) as Book;

describe('SubjectPromptService', () => {
  let service: SubjectPromptService;
  let update: Mock;

  beforeEach(() => {
    update = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: Repo, useValue: { update } }] });
    service = TestBed.inject(SubjectPromptService);
  });

  it('asks once for a finished book without a subject', () => {
    service.ask(book());
    expect(service.book()?.id).toBe('b1');
    service.skip();
    service.ask(book());
    expect(service.book()).toBeNull();
  });

  it('does not ask for unfinished books or books with a subject', () => {
    service.ask(book({ status: 'reading' }));
    service.ask(book({ id: 'b2', subject: 'history' }));
    expect(service.book()).toBeNull();
  });

  it('saves the chosen subject without overwriting one set elsewhere', async () => {
    service.ask(book());
    await service.choose('science');
    expect(service.book()).toBeNull();
    const patcher = update.mock.calls.at(-1)![2] as (b: Book) => Partial<Book> | null;
    expect(patcher(book())).toEqual({ subject: 'science' });
    expect(patcher(book({ subject: 'history' }))).toBeNull();
  });
});
