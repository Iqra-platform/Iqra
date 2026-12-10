import { TestBed } from '@angular/core/testing';
import { DEBUG_TOOLS } from './debug-flag';
import { DebugTrigger, SHAKE_JOLT, VERSION_TAPS } from './debug-trigger';
import { DIAG_LIMIT, captureConsole, captureFetch, clearDiag, diag, diagEntries, formatDiag, tapTarget } from './diag-log';

function motion(x: number, y = 0, z = 9.8): Pick<DeviceMotionEvent, 'accelerationIncludingGravity'> {
  return { accelerationIncludingGravity: { x, y, z } as DeviceMotionEventAcceleration };
}

describe('Dev debug tools', () => {
  beforeEach(() => clearDiag());

  it('are on in the test (non-production) build', () => {
    expect(DEBUG_TOOLS).toBe(true);
  });

  it('keeps the last entries only and formats them as one line each', () => {
    for (let i = 0; i < DIAG_LIMIT + 20; i++) diag('sync', `line ${i}`, { n: i, ids: ['a', 'b'] });
    const list = diagEntries();
    expect(list.length).toBe(DIAG_LIMIT);
    expect(list[0].message).toBe('line 20');
    expect(formatDiag(list.slice(-1))).toMatch(/\[sync\] line 519 n=519 ids=\[a,b\]$/);
  });

  it('opens after seven quick taps on the version, not fewer', () => {
    const trigger = TestBed.inject(DebugTrigger);
    for (let i = 0; i < VERSION_TAPS - 1; i++) trigger.versionTapped(1_000 + i * 100);
    expect(trigger.open()).toBe(false);
    trigger.versionTapped(1_700);
    expect(trigger.open()).toBe(true);
    trigger.close();
    expect(trigger.open()).toBe(false);
  });

  it('opens on a shake but not on a single jolt or slow tilting', () => {
    const trigger = TestBed.inject(DebugTrigger);
    trigger.onMotion(motion(0), 0);
    trigger.onMotion(motion(SHAKE_JOLT + 1), 100);
    trigger.onMotion(motion(1), 2_000);
    trigger.onMotion(motion(2), 2_100);
    expect(trigger.open()).toBe(false);
    trigger.onMotion(motion(-SHAKE_JOLT), 3_000);
    trigger.onMotion(motion(SHAKE_JOLT), 3_200);
    trigger.onMotion(motion(-SHAKE_JOLT), 3_400);
    expect(trigger.open()).toBe(true);
  });

  it('copies console errors and warnings into the log and still prints them', () => {
    const printed: unknown[][] = [];
    const fake = { error: (...a: unknown[]) => printed.push(a), warn: (...a: unknown[]) => printed.push(a) } as unknown as Console;
    captureConsole(fake);
    fake.error('Could not save', new Error('quota'));
    fake.warn({ code: 7 });
    expect(printed.length).toBe(2);
    expect(formatDiag(diagEntries())).toContain('[console.error] Could not save Error: quota');
    expect(formatDiag(diagEntries())).toContain('[console.warn] {"code":7}');
  });

  it('logs failed requests without their query string', async () => {
    const win = {
      fetch: async (input: RequestInfo | URL) => {
        if (String(input).includes('down')) throw new TypeError('Failed to fetch');
        return new Response('', { status: String(input).includes('missing') ? 404 : 200 });
      },
    } as Pick<Window, 'fetch'>;
    captureFetch(win);
    await win.fetch('https://example.test/ok?access_token=secret');
    await win.fetch('https://example.test/missing?access_token=secret', { method: 'POST' });
    await expect(win.fetch('https://example.test/down')).rejects.toThrow();
    const text = formatDiag(diagEntries());
    expect(text).not.toContain('/ok');
    expect(text).toContain('POST example.test/missing → 404');
    expect(text).toContain('GET example.test/down failed');
    expect(text).not.toContain('secret');
  });

  it('names the control a tap landed on', () => {
    const button = document.createElement('button');
    button.setAttribute('data-testid', 'mark-finished');
    const icon = document.createElement('span');
    button.appendChild(icon);
    expect(tapTarget(icon)).toBe('button "mark-finished"');
    expect(tapTarget(document.createElement('div'))).toBeNull();
  });
});
