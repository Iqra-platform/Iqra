import { registerPlugin } from '@capacitor/core';
import { DEBUG_TOOLS } from '../debug/debug-flag';
import type { AnalyticsTransport } from './analytics.service';
import type { EventName, Parameters } from './events';

interface Bridge {
  configure(options: { enabled: boolean; id: string | null }): Promise<void>;
  record(options: { name: EventName; values: Parameters }): Promise<void>;
}

export function nativeTransport(): AnalyticsTransport {
  if (DEBUG_TOOLS) {
    return { configure: async () => undefined, record: () => undefined };
  }
  const plugin = registerPlugin<Bridge>('IqraAnalytics');
  return {
    configure: (enabled, id) => plugin.configure({ enabled, id }),
    record: (name, values) => { void plugin.record({ name, values }).catch(() => undefined); },
  };
}
