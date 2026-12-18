import type { CommunicationSession } from '../communication/communication';
import {
  CalendarAuthError,
  CalendarTransientError,
  type CalendarApi,
  type CalendarEvent,
  type CalendarEventInfo,
} from './calendar-api';

/**
 * CalendarApi backed by the Iqra Drive Gateway (`/v1/calendar/*`).
 * Keeps Google Calendar tokens exclusively on the server (decision G5).
 */
export class GatewayCalendar implements CalendarApi {
  constructor(private readonly session: CommunicationSession) {}

  async ensureCalendar(existingId?: string): Promise<string> {
    const res = await this.call('/v1/calendar/calendars', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(existingId ? { existingId } : {}),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    });
    const data = (await res.json()) as { id: string };
    return data.id;
  }

  async listFutureEvents(calendarId: string): Promise<CalendarEventInfo[]> {
    const res = await this.call(`/v1/calendar/events?calendarId=${encodeURIComponent(calendarId)}`, { method: 'GET' });
    return (await res.json()) as CalendarEventInfo[];
  }

  async insert(calendarId: string, e: CalendarEvent): Promise<'created' | 'exists'> {
    const res = await this.call('/v1/calendar/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: e.id,
        calendarId,
        title: e.title,
        description: e.description,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    });
    const data = (await res.json()) as { outcome?: 'created' | 'exists' };
    return data.outcome === 'exists' ? 'exists' : 'created';
  }

  async update(calendarId: string, e: CalendarEvent): Promise<void> {
    await this.call(`/v1/calendar/events/${encodeURIComponent(e.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        calendarId,
        title: e.title,
        description: e.description,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    });
  }

  async remove(calendarId: string, id: string): Promise<void> {
    const res = await this.call(
      `/v1/calendar/events/${encodeURIComponent(id)}?calendarId=${encodeURIComponent(calendarId)}`,
      { method: 'DELETE' },
      [404, 410],
    );
    void res;
  }

  private async call(path: string, init: RequestInit, accept: number[] = []): Promise<Response> {
    if (!this.session.accountId()) throw new CalendarAuthError('No Gateway session');
    const res = await this.session.request(path, init);
    if (res.ok || accept.includes(res.status)) return res;
    if (res.status === 401 || res.status === 403) {
      throw new CalendarAuthError(`Calendar refused the request (${res.status})`, res.status);
    }
    throw new CalendarTransientError(`Calendar request failed: ${res.status}`, res.status);
  }
}
