import { registerPlugin } from '@capacitor/core';
import type { AnalyticsTransport } from './analytics.service';
import type { EventName, Parameters } from './events';

interface Bridge {
  configure(options: { enabled: boolean; id: string | null }): Promise<void>;
  record(options: { name: EventName; values: Parameters }): Promise<void>;
}

export function nativeTransport(): AnalyticsTransport {
  const plugin = registerPlugin<Bridge>('IqraAnalytics');
  return {
    configure: (enabled, id) => plugin.configure({ enabled, id }),
    record: (name, values) => { void plugin.record({ name, values }).catch(() => undefined); },
  };
}
