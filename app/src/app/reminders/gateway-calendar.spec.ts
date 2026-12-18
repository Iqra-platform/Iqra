import { describe, expect, it, vi } from 'vitest';
import type { CommunicationSession } from '../communication/communication';
import { CalendarAuthError, CalendarTransientError } from './calendar-api';
import { GatewayCalendar } from './gateway-calendar';

function makeSession(accountId: string | null, handler: (path: string, init?: RequestInit) => Promise<Response>) {
  const request = vi.fn(handler);
  const session: CommunicationSession = { accountId: () => accountId, request };
  return { session, request };
}

describe('GatewayCalendar', () => {
  it('ensures calendars and manages events via /v1/calendar/*', async () => {
    const { session } = makeSession('acc-1', async (path, init) => {
      if (path === '/v1/calendar/calendars' && init?.method === 'POST') {
        return Response.json({ id: 'cal_1', summary: 'Iqra' });
      }
      if (path === '/v1/calendar/events?calendarId=cal_1' && init?.method === 'GET') {
        return Response.json([{ id: 'iqra1', start: '2026-12-19T20:00:00+02:00', status: 'confirmed', title: 'Read', description: '' }]);
      }
      if (path === '/v1/calendar/events' && init?.method === 'POST') {
        return Response.json({ outcome: 'created', id: 'iqra1' });
      }
      if (path === '/v1/calendar/events/iqra1' && init?.method === 'PUT') {
        return Response.json({ id: 'iqra1' });
      }
      if (path === '/v1/calendar/events/iqra1?calendarId=cal_1' && init?.method === 'DELETE') {
        return new Response(null, { status: 404 });
      }
      throw new Error('Unexpected path: ' + path);
    });

    const cal = new GatewayCalendar(session);
    expect(await cal.ensureCalendar('cal_1')).toBe('cal_1');
    expect(await cal.listFutureEvents('cal_1')).toHaveLength(1);
    expect(await cal.insert('cal_1', { id: 'iqra1', startsAt: '2026-12-19T20:00:00+02:00', endsAt: '2026-12-19T20:15:00+02:00', title: 'Read', description: '' })).toBe('created');
    await cal.update('cal_1', { id: 'iqra1', startsAt: '2026-12-19T20:00:00+02:00', endsAt: '2026-12-19T20:15:00+02:00', title: 'Read 2', description: '' });
    await cal.remove('cal_1', 'iqra1');
  });

  it('maps 401/403 to CalendarAuthError and 429/5xx to CalendarTransientError', async () => {
    const { session: s1 } = makeSession('acc-1', async () => new Response(null, { status: 403 }));
    await expect(new GatewayCalendar(s1).ensureCalendar()).rejects.toBeInstanceOf(CalendarAuthError);

    const { session: s2 } = makeSession('acc-1', async () => new Response(null, { status: 429 }));
    await expect(new GatewayCalendar(s2).ensureCalendar()).rejects.toBeInstanceOf(CalendarTransientError);
  });
});
