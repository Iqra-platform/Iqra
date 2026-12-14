import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { TRACKS, SPECIALS } from '../badges/badge-catalog';
import { translate } from '../core/app-language';
import { CLOCK } from '../core/clock';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import type { Notice } from './communication';

interface Award {
  id: string;
  earnedAt: number;
  readAt: number | null;
}

const names = new Map<string, { en: string; ar: string }>([
  ...TRACKS.flatMap(track => track.levels.map((level, index) => [track.id + ':' + (index + 1), level] as const)),
  ...SPECIALS.map(special => ['special:' + special.id, special] as const),
]);

function preferenceKey(subject: string): string {
  return 'badgeNotices.' + encodeURIComponent(subject);
}

function validate(value: unknown): Award[] {
  if (!Array.isArray(value)) return [];
  return value.filter((award): award is Award =>
    award !== null && typeof award === 'object' && names.has(award.id) &&
    Number.isSafeInteger(award.earnedAt) && award.earnedAt >= 0 && award.earnedAt <= 8.64e15 &&
    (award.readAt === null || Number.isSafeInteger(award.readAt) && award.readAt >= 0 && award.readAt <= 8.64e15),
  ).slice(0, names.size);
}

/** This device remembers only earned badge ids and read markers. */
@Injectable({ providedIn: 'root' })
export class BadgeInbox {
  private readonly auth = inject(AuthApi, { optional: true });
  private readonly clock = inject(CLOCK);
  private readonly state = signal<{ subject: string; awards: Award[] } | null>(null);
  readonly scope = computed(() => this.auth && this.auth.state() !== 'signed-out' ? this.auth.profile()?.subject ?? null : null);
  private readonly awards = computed(() => {
    const scope = this.scope();
    const state = this.state();
    return scope && state?.subject === scope ? state.awards : [];
  });
  readonly unread = computed(() => this.awards().filter(award => award.readAt === null).length);
  readonly items = computed<Notice[]>(() => this.awards().map(award => {
    const badge = names.get(award.id)!;
    return {
      id: 'local-badge:' + award.id,
      source: 'badge',
      title: translate('Badge earned', 'كسبت شارة جديدة'),
      body: translate(badge.en, badge.ar),
      createdAt: new Date(award.earnedAt).toISOString(),
      readAt: award.readAt === null ? null : new Date(award.readAt).toISOString(),
      target: { kind: 'badge' },
    };
  }));

  constructor() {
    effect(() => {
      const scope = this.scope();
      if (!scope) {
        this.state.set(null);
      } else if (untracked(this.state)?.subject !== scope) {
        this.state.set({ subject: scope, awards: this.load(scope) });
      }
    });
  }

  record(subject: string, earned: { id: string; earnedAt: number }[]): void {
    if (subject !== this.scope()) return;
    const existing = this.load(subject);
    const seen = new Set(existing.map(award => award.id));
    const merged = [...existing];
    for (const award of validate(earned.map(award => ({ ...award, readAt: null })))) {
      if (seen.has(award.id)) continue;
      seen.add(award.id);
      merged.push(award);
    }
    if (merged.length !== existing.length) this.save(subject, merged);
  }

  mark(subject: string, ids: readonly string[]): void {
    if (subject !== this.scope() || !ids.length) return;
    const requested = new Set(ids);
    const now = this.clock.now();
    const existing = this.load(subject);
    if (!existing.some(award => award.readAt === null && requested.has('local-badge:' + award.id))) return;
    this.save(subject, existing.map(award => award.readAt === null && requested.has('local-badge:' + award.id)
      ? { ...award, readAt: now } : award));
  }

  private load(subject: string): Award[] {
    return validate(getDevicePref<unknown>(preferenceKey(subject), this.state()?.subject === subject ? this.state()!.awards : []));
  }

  private save(subject: string, awards: Award[]): void {
    setDevicePref(preferenceKey(subject), awards);
    this.state.set({ subject, awards });
  }
}
