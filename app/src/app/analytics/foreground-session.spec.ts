import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ForegroundSession } from './foreground-session';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('emits one session summary and one 10s activity signal during quiet reading', () => {
  const onEnd = vi.fn();
  const onActivity = vi.fn();
  const session = new ForegroundSession(onEnd, onActivity, Date.now, Date.now);
  session.start();
  session.start();
  vi.advanceTimersByTime(135_000);
  expect(onActivity).toHaveBeenCalledTimes(1);
  expect(onEnd).not.toHaveBeenCalled();
  session.stop(true);
  session.stop(true);
  expect(onEnd).toHaveBeenCalledTimes(1);
  expect(onEnd).toHaveBeenCalledWith(135);
  vi.advanceTimersByTime(120_000);
  expect(onEnd).toHaveBeenCalledTimes(1);
});

it('skips very short sessions (< 3s) and triggers activity threshold on tail stop', () => {
  const onEnd = vi.fn();
  const onActivity = vi.fn();
  const session = new ForegroundSession(onEnd, onActivity, Date.now, Date.now);
  session.start();
  vi.advanceTimersByTime(2_000);
  session.stop(true);
  expect(onEnd).not.toHaveBeenCalled();
  expect(onActivity).not.toHaveBeenCalled();

  session.start();
  vi.advanceTimersByTime(12_000);
  session.stop(true);
  expect(onActivity).toHaveBeenCalledTimes(1);
  expect(onEnd).toHaveBeenCalledWith(12);
});

it('resets active duration across a suspended clock gap and drops tail on revocation', () => {
  let monotonic = 0;
  const onEnd = vi.fn();
  const session = new ForegroundSession(onEnd, undefined, () => monotonic, Date.now);
  session.start();
  vi.advanceTimersByTime(30_000);
  monotonic += 30_000;
  vi.advanceTimersByTime(30_000);
  monotonic += 15_000;
  session.stop(false);
  expect(onEnd).not.toHaveBeenCalled();
});
