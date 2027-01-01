import { afterEach, expect, it, vi } from 'vitest';
import {
  activationStep, bookAdded, bookOpened, communityAction, featureUsed,
  operationFailed, operationSucceeded, readingMilestone, sessionEnded, sessionOpened,
  setAnalyticsConsent, setEventSink,
} from './events';

afterEach(() => {
  setAnalyticsConsent(false);
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('iqra.device.')) localStorage.removeItem(key);
  }
});

it('blocks events until opt-in, emits v2 events with deduplicated activation, and stops on opt-out', () => {
  const transport = vi.fn();
  setAnalyticsConsent(false);
  setEventSink(transport);
  sessionOpened('launch');
  expect(transport).not.toHaveBeenCalled();

  setAnalyticsConsent(true);
  sessionOpened('launch');
  bookAdded('pdf', 'local');
  bookAdded('epub', 'drive');
  bookOpened('pdf');
  readingMilestone('pdf', '50');
  featureUsed('area_highlight', 'save');
  featureUsed('highlight', 'save');
  operationSucceeded('sync_manual');
  operationFailed('translate', 'offline');
  communityAction('tab_open');
  sessionEnded(2);
  sessionEnded(125);

  expect(transport.mock.calls).toEqual([
    ['iqra_session', { action: 'launch' }],
    ['iqra_reading', { action: 'book_added', format: 'pdf', source: 'local' }],
    ['iqra_activation', { step: 'first_book_added' }],
    ['iqra_reading', { action: 'book_added', format: 'epub', source: 'drive' }],
    ['iqra_reading', { action: 'book_opened', format: 'pdf' }],
    ['iqra_activation', { step: 'first_book_opened' }],
    ['iqra_reading', { action: 'milestone', format: 'pdf', milestone: '50' }],
    ['iqra_feature', { feature: 'area_highlight', action: 'save' }],
    ['iqra_activation', { step: 'first_annotation' }],
    ['iqra_feature', { feature: 'highlight', action: 'save' }],
    ['iqra_operation', { operation: 'sync_manual', outcome: 'ok' }],
    ['iqra_operation', { operation: 'translate', outcome: 'fail', reason: 'offline' }],
    ['iqra_community', { action: 'tab_open' }],
    ['iqra_session', { action: 'end', duration_sec: 125 }],
  ]);

  activationStep('first_book_added');
  expect(transport).toHaveBeenCalledTimes(14);

  setAnalyticsConsent(false);
  sessionOpened('resume');
  sessionEnded(90);
  expect(transport).toHaveBeenCalledTimes(14);
});
