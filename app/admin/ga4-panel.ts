import { Component, signal } from '@angular/core';
import { input } from '@angular/core';
import type { Language } from './settings';

type Ga4Report = {
  generatedAt: string;
  propertyId: string;
  summary: {
    dau: number;
    wau: number;
    mau: number;
    newUsers28d: number;
    sessions28d: number;
    engagedSessions28d: number;
    engagementRate: number;
    avgSessionSec: number;
    pageViews28d: number;
  };
  topEvents: { name: string; count: number }[];
  topCountries: { country: string; activeUsers: number }[];
};

@Component({
  selector: 'iqra-ga4-panel',
  templateUrl: './ga4-panel.html',
})
export class AdminGa4Panel {
  readonly language = input.required<Language>();
  readonly state = signal<'loading' | 'live' | 'unconnected' | 'error'>('loading');
  readonly report = signal<Ga4Report | null>(null);

  constructor() { void this.load(); }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  num(v: number | null | undefined) { return v == null ? '—' : new Intl.NumberFormat(this.language()).format(v); }
  pct(v: number | null | undefined) { return v == null ? '—' : `${(v * 100).toFixed(1)}%`; }
  duration(sec: number | null | undefined) {
    if (sec == null || sec <= 0) return '—';
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  async load() {
    this.state.set('loading');
    try {
      const res = await fetch('/admin/analytics/ga4', { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 204 || res.status === 404) {
        this.report.set(null);
        this.state.set('unconnected');
        return;
      }
      if (!res.ok) {
        this.report.set(null);
        this.state.set('error');
        return;
      }
      this.report.set(await res.json() as Ga4Report);
      this.state.set('live');
    } catch {
      this.report.set(null);
      this.state.set('error');
    }
  }
}
