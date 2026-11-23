import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ForegroundSession } from './foreground-session';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('reports two checkpoints and one tail during 135 seconds of quiet reading', () => {
  const report = vi.fn();
  const session = new ForegroundSession(report, Date.now, Date.now);
  session.start();
  session.start();
  vi.advanceTimersByTime(135_000);
  session.stop(true);
  session.stop(true);
  expect(report.mock.calls).toEqual([[60, 1], [60, 2], [15, 2]]);
  vi.advanceTimersByTime(120_000);
  expect(report).toHaveBeenCalledTimes(3);
});

it('counts five uninterrupted hours and restarts the session after losing foreground', () => {
  const report = vi.fn();
  const session = new ForegroundSession(report, Date.now, Date.now);
  session.start();
  vi.advanceTimersByTime(300 * 60_000);
  expect(report).toHaveBeenCalledTimes(300);
  expect(report).toHaveBeenLastCalledWith(60, 300);
  session.stop(true);
  session.start();
  vi.advanceTimersByTime(5_000);
  session.stop(true);
  expect(report).toHaveBeenLastCalledWith(5, 0);
});

it('starts a new run across a suspended clock gap and drops a tail on revocation', () => {
  let monotonic = 0;
  const report = vi.fn();
  const session = new ForegroundSession(report, () => monotonic, Date.now);
  session.start();
  vi.advanceTimersByTime(60_000);
  expect(report).not.toHaveBeenCalled();
  monotonic += 60_000;
  vi.advanceTimersByTime(60_000);
  expect(report).toHaveBeenLastCalledWith(60, 1);
  monotonic += 15_000;
  session.stop(false);
  expect(report).toHaveBeenCalledTimes(1);
});
