import { afterEach, expect, it, vi } from 'vitest';
import { appOpened, featureUsed, operationFailed, setAnalyticsConsent, setEventSink } from './events';

afterEach(() => {
  setAnalyticsConsent(false);
  localStorage.removeItem('iqra.device.usage-analytics');
});

it('blocks events until opt-in, emits only declared parameters, and stops on opt-out', () => {
  const transport = vi.fn();
  setAnalyticsConsent(false);
  setEventSink(transport);
  appOpened('launch');
  expect(transport).not.toHaveBeenCalled();
  setAnalyticsConsent(true);
  appOpened('launch');
  featureUsed('area_highlight');
  operationFailed('translate', 'offline');
  expect(transport.mock.calls).toEqual([
    ['iqra_app_open', { open_kind: 'launch' }],
    ['iqra_feature', { feature: 'area_highlight' }],
    ['iqra_failure', { operation: 'translate', reason: 'offline' }],
  ]);
  setAnalyticsConsent(false);
  appOpened('resume');
  expect(transport).toHaveBeenCalledTimes(3);
});
