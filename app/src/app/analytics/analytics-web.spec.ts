import { expect, it } from 'vitest';
import { isProductionAnalyticsHost } from './analytics-web';

it('allows production GA4 only on non-dev, non-preview, non-automated hosts', () => {
  expect(isProductionAnalyticsHost('iqra.example.com', false, false)).toBe(true);
  expect(isProductionAnalyticsHost('localhost', false, false)).toBe(false);
  expect(isProductionAnalyticsHost('127.0.0.1', false, false)).toBe(false);
  expect(isProductionAnalyticsHost('[::1]', false, false)).toBe(false);
  expect(isProductionAnalyticsHost('iqra-dev.ibrahim0diab.workers.dev', false, false)).toBe(false);
  expect(isProductionAnalyticsHost('preview-pr.iqra.pages.dev', false, false)).toBe(false);
  expect(isProductionAnalyticsHost('iqra.example.com', true, false)).toBe(false);
  expect(isProductionAnalyticsHost('iqra.example.com', false, true)).toBe(false);
  expect(isProductionAnalyticsHost('', false, false)).toBe(false);
});
