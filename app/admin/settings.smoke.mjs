import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

const definitions = JSON.parse(await readFile(new URL('./settings-catalog.json', import.meta.url)));
const state = { switches: {}, limits: { free: {}, subscriber: {} } };
const saved = [];
let settingsReads = 0;
let customerReads = 0;
let usageReportWrites = 0;
let couponCampaign = null;
let couponInput = null;
const catalog = {
  revision: 0,
  writable: false,
  plans: [
    { code: 'free', nameAr: 'المجانية', nameEn: 'Free', active: true, accounts: 1, archiveBlocked: true },
    { code: 'subscriber', nameAr: 'المشتركون', nameEn: 'Subscriber', active: true, accounts: 2, archiveBlocked: true },
  ],
};
let catalogAvailable = false;
const planChanges = [];
const ticketSummary = {
  id: 'c2e4d04c-714d-4984-907c-9ad8f75fd225', reference: 123, kind: 'bug', subject: 'Synthetic device report',
  status: 'new', revision: 1, createdAt: '2026-12-14T10:00:00Z', updatedAt: '2026-12-14T10:00:00Z',
};
const ticketDetail = {
  steps: 'Open the library and return',
  diagnostics: { appVersion: '2.0.0', osVersion: '15', platform: 'android', deviceClass: 'phone' },
  messages: [{ id: 'first', authorKind: 'reader', body: 'One report', createdAt: ticketSummary.createdAt }],
};
const supportChanges = [];
const supportPolicyWrites = [];
let supportPolicy = { revision: 0, cooldownSeconds: 60, perHour: 3, perDay: 5 };
let supportPolicyConflict = true;
let failOnce = true;
let campaignsAvailable = false;
let campaignDraft = null;
const campaignRequests = [];
const output = new URL('../dist/admin/browser/', import.meta.url);
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const screenshotDirectory = process.env.IQRA_ADMIN_SCREENSHOTS;
async function bodyFor(request) {
  let body = '';
  for await (const chunk of request) body += chunk;
  return JSON.parse(body);
}
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/admin/campaigns')) {
    if (!campaignsAvailable) return response.writeHead(404).end();
    const sendJson = (status, body) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    if (url.pathname === '/admin/campaigns' && request.method === 'GET') {
      return sendJson(200, { items: campaignDraft ? [campaignDraft] : [], nextCursor: null });
    }
    const patch = await bodyFor(request);
    campaignRequests.push({ path: url.pathname, method: request.method, patch });
    if (url.pathname === '/admin/campaigns' && request.method === 'POST') {
      assert.ok(request.headers['idempotency-key']);
      campaignDraft = { ...patch, id: '598c38c8-137d-4a09-957b-0f12171ffd2a', revision: 1, updatedAt: '2026-12-14T10:00:00Z' };
      return sendJson(201, campaignDraft);
    }
    assert.equal(patch.revision, campaignDraft.revision);
    if (url.pathname === '/admin/campaigns/' + campaignDraft.id && request.method === 'PUT') {
      campaignDraft = { ...campaignDraft, ...patch, revision: campaignDraft.revision + 1 };
      return sendJson(200, campaignDraft);
    }
    const confirmation = '03a72536-3816-4e67-adbe-8a75d914d4f5';
    if (url.pathname === '/admin/campaigns/' + campaignDraft.id + '/preview' && request.method === 'POST') {
      return sendJson(200, { revision: campaignDraft.revision, cutoff: '2026-12-14T10:00:00Z', matchingAccounts: 2200,
        deliveryEstimateAvailable: false,
        ...(campaignDraft.channel === 'in_app' ? { confirmation, eligibleAccounts: 25, withinLimit: true } : {}),
      });
    }
    if (url.pathname === '/admin/campaigns/' + campaignDraft.id + '/send' && request.method === 'POST') {
      assert.equal(request.headers['idempotency-key'], confirmation);
      assert.deepEqual(patch, { revision: campaignDraft.revision, confirmation, confirmAll: true });
      return sendJson(200, { deliveredAccounts: 23 });
    }
    return response.writeHead(404).end();
  }
  if (url.pathname === '/admin/support/policy') {
    if (request.method === 'GET') {
      return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(supportPolicy));
    }
    assert.equal(request.method, 'PUT');
    const { revision, reason, ...values } = await bodyFor(request);
    if (supportPolicyConflict) {
      supportPolicyConflict = false;
      supportPolicy = { ...supportPolicy, revision: 1, perDay: 6 };
      return response.writeHead(409).end();
    }
    assert.equal(revision, supportPolicy.revision);
    supportPolicyWrites.push({ revision, reason, ...values });
    supportPolicy = { ...values, revision: revision + 1 };
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(supportPolicy));
  }
  if (url.pathname === '/admin/reports/usage') {
    if (request.method === 'GET') {
      if (url.searchParams.get('from') !== '0001-01-01') return response.writeHead(204).end();
      const countries = ['EG','US','FR','DE','IT','ES','GB','CA','AU','BR','JP','NZ']
        .map(country => ({country, accounts: 2, subscribers: 1}));
      return response.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify({
        from: '0001-01-01', through: url.searchParams.get('through'), generatedAt: '2026-12-17T14:00:00Z',
        coverage: {status:'observed_only', requestedDays:2, daysWithSamples:2, dailyReports:2, allTime:true},
        metrics: {currentAccounts:{total:24,subscribers:12,couponAccounts:2,newAccounts:4},
          attention:{openMessages:3,pastDue:1,uploadDenials:2},
          activity:{dau:12,mau:24,dauSubscribers:6,mauSubscribers:12,sampledDays:2,countries,trend:[{date:'2026-12-15',accounts:8},{date:'2026-12-16',accounts:12}]},
          collections:[{date:'2026-12-15',currency:'EGP',grossMinor:'10000',refundMinor:'0',review:0,failures:0},{date:'2026-12-16',currency:'EGP',grossMinor:'22000',refundMinor:'1000',review:0,failures:1}], observedDenials:[]}
      }));
    }
    usageReportWrites++;
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      from: url.searchParams.get('from'), through: url.searchParams.get('through'), generatedAt: '2026-12-17T14:00:00Z',
      coverage: { status: 'observed_only', requestedDays: 7, daysWithSamples: 2, dailyReports: 2 },
      metrics: { observedAccounts: 10, settledThresholds:[{limitKey:'books.up.bytesPerDay',threshold:25,observedAccounts:10,reachedAccounts:6,subscriberObserved:4,subscriberReached:2,freeObserved:6,freeReached:4},{limitKey:'books.up.bytesPerDay',threshold:90,observedAccounts:10,reachedAccounts:2,subscriberObserved:4,subscriberReached:1,freeObserved:6,freeReached:1}], observedDenials: [{ limitKey: 'books.up.bytesPerDay', window: 'day', deniedOperations: 2, deniedAccounts: 1 }] }
    }));
  }
  if (url.pathname === '/admin/coupons') {
    if (request.method === 'GET') return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ items: couponCampaign ? [couponCampaign] : [], nextCursor: null }));
    let body = ''; for await (const chunk of request) body += chunk;
    couponInput = JSON.parse(body);
    couponCampaign = { id: 'c2e4d04c-714d-4984-907c-9ad8f75fd227', label: couponInput.label,
      durationMonths: couponInput.durationMonths, claimBefore: couponInput.claimBefore, cap: couponInput.redemptionCap,
      redeemed: 0, paused: false, revision: 1 };
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(couponCampaign));
  }
  if (url.pathname === '/admin/orders' || url.pathname === '/admin/orders/c2e4d04c-714d-4984-907c-9ad8f75fd228') {
    const order = { id: 'c2e4d04c-714d-4984-907c-9ad8f75fd228', accountId: 'ecbe1982-6c92-4262-97b6-87d423140770',
      amountMinor: '4900', currency: 'EGP', environment: 'test', createdAt: '2026-12-17T14:00:00Z', planCode: 'subscriber' };
    const result = url.pathname.endsWith('orders') ? { items: [order], nextCursor: null } : {
      order, attempts: [{ id: 'attempt-fixture', provider: 'sandbox', providerOrderRef: 'fixture-order', providerAttemptRef: null }],
      effects: [{ id: 'effect-fixture', kind: 'capture', amountMinor: '4900', occurredAt: '2026-12-17T14:00:00Z' }], truncated: false
    };
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
  }
  if (['/admin/customers', '/admin/customer-subscriptions'].includes(url.pathname)) {
    const first = { id: 'ecbe1982-6c92-4262-97b6-87d423140770', planCode: 'subscriber', state: 'active',
      joinedAt: '2026-11-01T06:00:00Z', maskedEmail: 'o•••@example.com' };
    const second = { ...first, id: 'ecbe1982-6c92-4262-97b6-87d423140771', maskedEmail: 't•••@example.com' };
    const accounts = [first, ...Array.from({length:9}, (_,index)=>({...first,id:'fixture-user-'+index,maskedEmail:'fixture-'+index+'@example.com'})),second];
    const subscription = { id: 'ecbe1982-6c92-4262-97b6-87d423140772', account: first, planCode: 'subscriber',
      source: 'manual', status: 'active', startedAt: '2026-11-15T00:00:00Z', periodEnd: null };
    const subscriptions = url.pathname.endsWith('customer-subscriptions');
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      items: subscriptions ? [subscription] : accounts.slice((Number(url.searchParams.get('page')||1)-1)*10,Number(url.searchParams.get('page')||1)*10), nextCursor:null, total:subscriptions?1:accounts.length,
    }));
  }
  if (/^\/admin\/customers\/[^/]+\/email$/.test(url.pathname) && request.method === 'POST') {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ email: 'long.reader.address.fixture@example.com' }));
  }
  if (url.pathname === '/admin/me') {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ email: 'owner@example.com', role: 'owner' }));
  }
  if (url.pathname === '/admin/team') {
    if (request.method === 'GET') {
      return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        items: [
          { email: 'owner@example.com', role: 'owner', lastActiveAt: '2026-12-24T22:00:00Z' },
          { email: 'support@example.com', role: 'support', lastActiveAt: '2026-12-23T15:00:00Z' },
        ],
      }));
    }
    return response.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true }));
  }
  if (url.pathname === '/admin/analytics/ga4') {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      generatedAt: '2026-12-24T09:00:00Z',
      propertyId: '123456789',
      summary: {
        dau: 18, wau: 46, mau: 120, stickinessPct: 15.0,
        newUsers28d: 34, returningUsers28d: 86,
        sessions28d: 260, engagedSessions28d: 210,
        engagementRate: 0.808, avgSessionSec: 412, pageViews28d: 940,
      },
      dailyTrend: [
        { date: '2026-12-18', activeUsers: 12, sessions: 20 },
        { date: '2026-12-19', activeUsers: 15, sessions: 24 },
        { date: '2026-12-20', activeUsers: 22, sessions: 35 },
        { date: '2026-12-21', activeUsers: 19, sessions: 29 },
        { date: '2026-12-22', activeUsers: 24, sessions: 38 },
        { date: '2026-12-23', activeUsers: 17, sessions: 27 },
        { date: '2026-12-24', activeUsers: 18, sessions: 28 },
      ],
      surfaces: [
        { surface: 'android', activeUsers: 72 },
        { surface: 'web', activeUsers: 31 },
        { surface: 'pwa', activeUsers: 17 },
      ],
      versions: [
        { version: '2.0.0', activeUsers: 88 },
        { version: '1.9.8', activeUsers: 24 },
        { version: '1.9.5', activeUsers: 8 },
      ],
      deliveryModes: [
        { mode: 'live', count: 820 },
        { mode: 'offline_replay', count: 180 },
      ],
      userStates: [
        { state: 'signed_in', activeUsers: 92 },
        { state: 'guest', activeUsers: 28 },
      ],
      activationFunnel: [
        { step: 'sign_in', users: 92 },
        { step: 'drive_connected', users: 84 },
        { step: 'first_book_added', users: 68 },
        { step: 'first_book_opened', users: 61 },
        { step: 'first_annotation', users: 37 },
      ],
      reading: {
        booksAdded: 140,
        booksOpened: 410,
        milestones: 95,
        pdfEvents: 490,
        epubEvents: 155,
      },
      operations: [
        { operation: 'sync_manual', attempts: 240, failures: 12, failedUsers: 3, successRatePct: 95.0, topReasons: [{ reason: 'timeout', count: 7, users: 2 }, { reason: 'offline', count: 5, users: 1 }] },
        { operation: 'sync_auto', attempts: 0, failures: 4, failedUsers: 1, successRatePct: null, topReasons: [{ reason: 'offline', count: 4, users: 1 }] },
        { operation: 'download', attempts: 90, failures: 2, failedUsers: 1, successRatePct: 97.8, topReasons: [{ reason: 'rate_limited', count: 2, users: 1 }] },
        { operation: 'book_open', attempts: 410, failures: 0, failedUsers: 0, successRatePct: 100.0, topReasons: [] },
      ],
      features: [
        { feature: 'highlight', users: 64, count: 310 },
        { feature: 'note', users: 48, count: 195 },
        { feature: 'translate', users: 39, count: 140 },
        { feature: 'listen', users: 21, count: 68 },
      ],
      topEvents: [
        { name: 'iqra_app_open', count: 420 },
        { name: 'iqra_feature', count: 310 },
        { name: 'iqra_attempt', count: 240 },
      ],
      topCountries: [
        { country: 'Egypt', activeUsers: 68 },
        { country: 'Saudi Arabia', activeUsers: 24 },
        { country: 'Germany', activeUsers: 12 },
      ],
      customDimensionsReady: true,
      missingCustomDimensions: [],
    }));
  }
  if (url.pathname === '/admin/capacity/latest' || url.pathname === '/admin/capacity/refresh') {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      schemaVersion: 3,
      generatedAt: '2026-12-24T08:00:00Z',
      nearestLimit: { labelEn: 'Durable Objects requests', labelAr: 'طلبات Durable Objects', pct: 74, daysToLimit: 9 },
      providers: [
        {
          id: 'drive', vendor: 'google', name: 'Google Drive API', planEn: 'Standard · Free', planAr: 'قياسية · مجانية',
          consoleUrl: 'https://console.cloud.google.com/',
          meters: [{ labelEn: 'Units / min (peak)', labelAr: 'وحدات / دقيقة', limitKind: 'rate', pct: 3.1, usedText: '31,000', limitText: '1,000,000', source: 'measured', sourceLabelEn: 'Gateway governor', sourceLabelAr: 'منظّم البوابة' }],
        },
        {
          id: 'do', vendor: 'cloudflare', name: 'Durable Objects', planEn: 'Workers Free', planAr: 'Workers المجانية',
          consoleUrl: 'https://dash.cloudflare.com/',
          meters: [
            { labelEn: 'Today requests (UTC)', labelAr: 'طلبات اليوم (UTC)', limitKind: 'hard', pct: 74, usedText: '74K', limitText: '100,000/day', source: 'actual', sourceLabelEn: 'Cloudflare', sourceLabelAr: 'Cloudflare' },
            { labelEn: 'SQLite rows written', labelAr: 'صفوف SQLite المكتوبة', limitKind: 'hard', pct: 22.5, usedText: '22.5K', limitText: '100,000/day', source: 'actual', sourceLabelEn: 'Cloudflare', sourceLabelAr: 'Cloudflare' },
            { labelEn: 'Duration (GB-s)', labelAr: 'مدة التشغيل (GB-s)', limitKind: 'hard', pct: 11.2, usedText: '1,456 GB-s', limitText: '13,000 GB-s/day', source: 'actual', sourceLabelEn: 'Cloudflare', sourceLabelAr: 'Cloudflare' },
          ],
        },
        {
          id: 'neon', vendor: 'neon', name: 'Neon PostgreSQL', planEn: 'Free', planAr: 'مجانية',
          consoleUrl: 'https://console.neon.tech/',
          meters: [
            { labelEn: 'Compute hours', labelAr: 'ساعات الحوسبة', limitKind: 'hard', pct: 38, usedText: '38 CU-h', limitText: '100 CU-h/mo', daysToLimit: 18, source: 'actual', sourceLabelEn: 'Neon API', sourceLabelAr: 'Neon API' },
            { labelEn: 'Storage', labelAr: 'التخزين', limitKind: 'hard', pct: 12, usedText: '123 MB', limitText: '1 GB', source: 'actual', sourceLabelEn: 'Neon API', sourceLabelAr: 'Neon API' },
          ],
        },
      ],
      health: {
        status: 'warn',
        alerts: [
          {
            id: 'ingest-dead-letters',
            severity: 'mid',
            titleEn: '2 failed ingest event(s) in dead-letter queue (24h)',
            titleAr: '2 حدث استيعاب فاشل في طابور المراجعة (24 ساعة)',
            detailEn: 'Top reason: invalid_schema',
            detailAr: 'السبب الأبرز: invalid_schema',
          },
        ],
        services: [
          { id: 'cloud-run', name: 'Google Cloud Run', status: 'ok', errorRateText: '5xx: 0 (0.00%) · 4xx: 3', latencyText: 'p50 42ms · p95 168ms', detailEn: 'Cold start p95: 920ms · Mem p95: 44% · CPU p95: 18% · Peak inst: 1', detailAr: 'الإقلاع البارد p95: 920ms · الذاكرة p95: 44% · المعالج p95: 18% · ذروة النسخ: 1', consoleUrl: 'https://console.cloud.google.com/run' },
          { id: 'workers', name: 'Cloudflare Workers', status: 'ok', errorRateText: '2 (0.03%)', latencyText: 'CPU p99 4.2ms', detailEn: '2 active script(s) · 7,450 requests', detailAr: '2 خدمة نشطة · 7,450 طلب', consoleUrl: 'https://dash.cloudflare.com/' },
          { id: 'durable-objects', name: 'Durable Objects', status: 'ok', errorRateText: '0 (0.00%)', latencyText: '1,456.0 GB-s', detailEn: 'Rows written: 22.5K · Stored: 18.4 MiB', detailAr: 'صفوف مكتوبة: 22.5K · التخزين: 18.4 MiB', consoleUrl: 'https://dash.cloudflare.com/' },
          { id: 'pipeline', name: 'Ingest Pipeline', status: 'warn', errorRateText: '24h: 2 · 7d: 2', latencyText: '—', detailEn: 'Top reason: invalid_schema', detailAr: 'السبب الأبرز: invalid_schema', consoleUrl: '' },
        ],
        workersByScript: [
          { scriptName: 'iqra-gateway-dev', requests: 6120, errors: 2, errorRatePct: 0.03, cpuP50Ms: 1.4, cpuP99Ms: 4.2 },
          { scriptName: 'iqra-admin-dev', requests: 1330, errors: 0, errorRatePct: 0.0, cpuP50Ms: 0.8, cpuP99Ms: 2.1 },
        ],
      },
      trends: {
        workers7d: [
          { date: '2026-12-18', requests: 4100, errors: 0 },
          { date: '2026-12-19', requests: 5200, errors: 1 },
          { date: '2026-12-20', requests: 6300, errors: 0 },
          { date: '2026-12-21', requests: 5800, errors: 0 },
          { date: '2026-12-22', requests: 7100, errors: 0 },
          { date: '2026-12-23', requests: 6800, errors: 0 },
          { date: '2026-12-24', requests: 7450, errors: 2 },
        ],
        do7d: [
          { date: '2026-12-18', requests: 3900, errors: 0 },
          { date: '2026-12-19', requests: 4800, errors: 0 },
          { date: '2026-12-20', requests: 5900, errors: 0 },
          { date: '2026-12-21', requests: 5400, errors: 0 },
          { date: '2026-12-22', requests: 6600, errors: 0 },
          { date: '2026-12-23', requests: 6100, errors: 0 },
          { date: '2026-12-24', requests: 6900, errors: 0 },
        ],
        governor7d: [
          { date: '2026-12-18', driveUnits: 120000, egressBytes: 50000000, peakUnitsPerMin: 2200, deferMinutes: 0, essentialMinutes: 0 },
          { date: '2026-12-19', driveUnits: 145000, egressBytes: 62000000, peakUnitsPerMin: 2900, deferMinutes: 0, essentialMinutes: 0 },
          { date: '2026-12-20', driveUnits: 190000, egressBytes: 84000000, peakUnitsPerMin: 3600, deferMinutes: 2, essentialMinutes: 0 },
          { date: '2026-12-21', driveUnits: 160000, egressBytes: 71000000, peakUnitsPerMin: 3100, deferMinutes: 0, essentialMinutes: 0 },
          { date: '2026-12-22', driveUnits: 210000, egressBytes: 95000000, peakUnitsPerMin: 4100, deferMinutes: 0, essentialMinutes: 0 },
          { date: '2026-12-23', driveUnits: 175000, egressBytes: 76000000, peakUnitsPerMin: 3300, deferMinutes: 0, essentialMinutes: 0 },
          { date: '2026-12-24', driveUnits: 198000, egressBytes: 88000000, peakUnitsPerMin: 3800, deferMinutes: 0, essentialMinutes: 0 },
        ],
      },
      costs: [
        { serviceEn: 'Cloudflare (Workers + DO)', serviceAr: 'Cloudflare', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Free plan', sourceAr: 'مجانية' },
        { serviceEn: 'Google Drive API', serviceAr: 'Google Drive API', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Free tier', sourceAr: 'مجانية' },
        { serviceEn: 'Neon PostgreSQL', serviceAr: 'Neon PostgreSQL', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Free plan', sourceAr: 'مجانية' },
      ],
      totalMonthToDate: '$0', totalProjected: '$0',
    }));
  }
  if (/^\/admin\/customers\/[^/]+\/errors$/.test(url.pathname)) {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      items: [
        { at: '2026-12-24T09:14:00Z', route: 'books.download', status: 429, code: 'limit_exceeded', meaningEn: 'Daily download limit reached', meaningAr: 'تم بلوغ الحد اليومي للتنزيل' },
        { at: '2026-12-23T22:03:00Z', route: 'sync.write', status: 503, code: 'busy', meaningEn: 'Gateway temporarily deferred', meaningAr: 'تأجيل مؤقت في البوابة' },
      ],
    }));
  }
  if (url.pathname === '/admin/audit') {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      items: [
        { id: 'aud-1', at: '2026-12-21T14:02:00Z', actor: 'owner@example.com', action: 'limits.update', targetType: 'plan', targetId: 'free', reason: 'Reduce Drive load' },
      ],
      total: 1,
    }));
  }
  if (url.pathname === '/admin/tickets') {
    const kind = url.searchParams.get('kind');
    const status = url.searchParams.get('status');
    const reference = url.searchParams.get('reference');
    const matches = (!kind || kind === ticketSummary.kind) && (!status || status === ticketSummary.status)
      && (!reference || Number(reference) === ticketSummary.reference);
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      items: matches ? [{ ...ticketSummary, steps: null, diagnostics: null }] : [], nextCursor: null,
    }));
  }
  if (url.pathname === '/admin/tickets/' + ticketSummary.id + '/customer' && request.method === 'GET') {
    customerReads++;
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      accountId: 'ecbe1982-6c92-4262-97b6-87d423140770', planCode: 'subscriber', state: 'active',
      joinedAt: '2026-11-01T06:00:00Z', hasMoreSubscriptions: false,
      subscriptions: [{ planCode: 'subscriber', source: 'manual', status: 'active', periodEnd: null }],
    }));
  }
  if (url.pathname === '/admin/tickets/' + ticketSummary.id) {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ...ticketSummary, ...ticketDetail }));
  }
  if (url.pathname === '/admin/tickets/' + ticketSummary.id + '/updates' && request.method === 'POST') {
    const patch = await bodyFor(request);
    assert.ok(request.headers['idempotency-key']);
    if (failOnce) {
      failOnce = false;
      ticketSummary.revision++;
      return response.writeHead(409).end();
    }
    assert.equal(patch.revision, ticketSummary.revision);
    ticketSummary.revision++;
    ticketSummary.status = patch.status ?? ticketSummary.status;
    ticketDetail.messages.push({ id: 'staff-reply', authorKind: 'staff', body: patch.body, createdAt: ticketSummary.updatedAt });
    supportChanges.push(patch);
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(ticketSummary));
  }
  const planMatch = /^\/admin\/plans(?:\/([a-z0-9_]+)(\/limits)?)?$/.exec(request.url);
  if (planMatch) {
    if (!catalogAvailable) return response.writeHead(404).end();
    if (request.method === 'GET' && !planMatch[1]) {
      return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(catalog));
    }
    const patch = await bodyFor(request);
    assert.ok(request.headers['idempotency-key']);
    assert.ok(patch.reason);
    if (patch.revision !== catalog.revision) return response.writeHead(409).end();
    const current = catalog.plans.find(plan => plan.code === planMatch[1]);
    if (request.method === 'POST') {
      catalog.plans.push({ code: patch.code, nameAr: patch.nameAr, nameEn: patch.nameEn, active: true, accounts: 0, archiveBlocked: false });
      const base = patch.templateCode === 'free' ? 'free' : 'subscriber';
      state.limits[patch.code] = Object.fromEntries(Object.entries(definitions)
        .filter(([, definition]) => definition.type !== 'boolean').map(([key, definition]) => [key, definition.defaults[base]]));
      Object.assign(state.limits[patch.code], state.limits[patch.templateCode]);
    } else if (request.method === 'PATCH') {
      if ('active' in patch) current.active = patch.active;
      else Object.assign(current, { nameAr: patch.nameAr, nameEn: patch.nameEn });
    } else if (request.method === 'PUT' && planMatch[2]) {
      Object.assign(state.limits[current.code], patch.limits);
    } else if (request.method === 'DELETE') {
      assert.equal(patch.confirmed, true);
      assert.equal(current.accounts, 0);
      catalog.plans = catalog.plans.filter(plan => plan !== current);
    } else return response.writeHead(405).end();
    catalog.revision++;
    planChanges.push({ path: request.url, method: request.method, patch });
    return response.writeHead(request.method === 'POST' ? 201 : 204).end();
  }
  if (request.url === '/admin/switches') {
    if (request.method === 'PUT') {
      const patch = await bodyFor(request);
      saved.push(patch);
      Object.assign(state.switches, patch.switches);
      for (const [plan, limits] of Object.entries(patch.limits ?? {})) Object.assign(state.limits[plan], limits);
      response.writeHead(204).end();
      return;
    }
    settingsReads++;
    if (settingsReads === 1) return response.writeHead(502).end();
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(state));
    return;
  }
  const name = request.url === '/' ? 'index.html' : request.url.slice(1);
  if (!/^(?:media\/)?[a-zA-Z0-9_.-]+\.(html|js|css|woff2|svg)$/.test(name)) { response.writeHead(404).end(); return; }
  try {
    const bytes = await readFile(new URL(name, output));
    response.setHeader('Content-Type', types[name.slice(name.lastIndexOf('.'))]);
    response.end(bytes);
  } catch { response.writeHead(404).end(); }
});

server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' });
  const page = await browser.newPage();
  const sidebar = page.locator('.sidebar nav');
  await page.goto('http://127.0.0.1:' + server.address().port);

  // Today page: saved snapshots + lightweight GETs only, zero POST refresh and zero settings reads on launch.
  await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Needs attention', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Recent changes', exact: true }).click();
  await page.getByRole('heading', { name: 'Recent setting & admin changes', exact: true }).waitFor();
  await page.getByText('Reduce Drive load', { exact: true }).waitFor();
  await page.getByRole('button', { name: /Needs attention/ }).click();
  await expect(sidebar.getByRole('button', { name: /Today/ }).locator('.nav-count')).toHaveText('6');
  await expect(sidebar.getByRole('button', { name: /Messages/ }).locator('.nav-count')).toHaveText('3');
  await expect(sidebar.getByRole('button', { name: /Protection/ }).locator('.nav-count')).toHaveText('33');
  assert.equal(settingsReads, 0);
  assert.equal(usageReportWrites, 0);
  await expect(sidebar.locator('p').filter({ hasText: 'Daily work' })).toBeVisible();
  await expect(sidebar.locator('p').filter({ hasText: 'Business' })).toBeVisible();
  await expect(sidebar.locator('p').filter({ hasText: 'Operations' })).toBeVisible();
  await expect(sidebar.locator('p').filter({ hasText: 'Settings' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: /Usage lab/ })).toBeVisible();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '01-today.png'), fullPage: true });

  // Growth & revenue workspace (4 consolidated tabs: Product & growth, Subscriptions, Coupons, Revenue).
  await sidebar.getByRole('button', { name: /Growth & revenue/ }).click();
  await page.getByRole('heading', { name: 'Growth & revenue', exact: true }).waitFor();
  // Reporting period is hidden on Overview (GA4).
  assert.equal(await page.getByLabel('Reporting period').count(), 0);
  // Countries sub-tab shows Reporting period & first-party countries.
  await page.getByRole('button', { name: 'Countries', exact: true }).click();
  await page.getByRole('heading', { name: 'Countries', exact: true }).waitFor();
  await page.getByLabel('Reporting period').selectOption('all');
  await page.getByText('All time · available reporting history').waitFor();
  await page.getByRole('button', { name: 'Page 2', exact: true }).click();
  await page.getByText('New Zealand', { exact: true }).waitFor();
  await page.getByLabel('Reporting period').selectOption('custom');
  await page.getByLabel('From', { exact: true }).fill('2025-02-04');
  await page.getByLabel('Through', { exact: true }).fill('2025-02-01');
  await page.getByRole('button', { name: 'Apply dates' }).click();
  await page.getByRole('alert').getByText('Enter valid dates in order, through today.').waitFor();
  await page.getByLabel('Through', { exact: true }).fill('2025-02-10');
  await page.getByRole('button', { name: 'Apply dates' }).click();
  await page.getByText('2025-02-10', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await page.getByText('Activation funnel (28d)').waitFor();
  await page.getByText('Reading depth (28d)').waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '05-growth.png'), fullPage: true });
  await page.getByRole('button', { name: 'العربية' }).click();
  await page.getByRole('heading', { name: 'النمو والإيرادات', exact: true }).waitFor();
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  await page.getByRole('button', { name: 'English' }).click();

  // Revenue tab shows compact dignified "Not connected" state plus optional test payment ledger.
  await page.getByRole('button', { name: 'Revenue', exact: true }).click();
  await page.getByRole('heading', { name: 'Payment system not connected yet', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Reporting period').count(), 0);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '05b-revenue.png'), fullPage: true });
  await page.getByRole('button', { name: 'Inspect test payment ledger', exact: true }).click();
  const orders = page.locator('iqra-admin-orders');
  await orders.getByRole('button', { name: 'Details', exact: true }).click();
  await orders.getByText('fixture-order', { exact: true }).waitFor();

  // Coupons inside Growth & revenue (Create/Pause opens inside a popup modal).
  await page.getByRole('button', { name: 'Coupons', exact: true }).click();
  const coupons = page.locator('iqra-admin-coupons');
  await coupons.getByRole('button', { name: 'Create coupon', exact: true }).click();
  await expect(coupons.getByRole('dialog')).toBeVisible();
  await coupons.getByLabel('Code', { exact: true }).fill('V3-18-FIXTURE');
  await coupons.getByLabel('Campaign label').fill('Flexible duration');
  await coupons.getByLabel('Duration (months)').fill('١٨');
  await coupons.getByLabel('Redemption cap').fill('5');
  const tomorrow = new Date(Date.now()+86400000).toISOString().slice(0,16);
  await coupons.getByLabel('Claim before (UTC)').fill(tomorrow);
  await coupons.getByLabel('Reason').fill('Synthetic coupon');
  await coupons.getByText('I reviewed the change.').click();
  await coupons.getByRole('button', { name: 'Confirm change' }).click();
  await coupons.getByText('Flexible duration', { exact: true }).waitFor();
  assert.equal(couponInput.durationMonths,18);

  // Capacity & cost with compact inline Refresh bar (no bulky hero banner or Phase 2 subtitle).
  await sidebar.getByRole('button', { name: 'Capacity & cost', exact: true }).click();
  await page.locator('iqra-admin-capacity').getByRole('button', { name: /Refresh/ }).waitFor();
  assert.equal(await page.getByText('Waiting for provider snapshots').count(), 0);
  assert.equal(await page.getByText(/Phase 2 connection plan/).count(), 0);
  await expect(page.getByText('Google Drive API', { exact: true }).first()).toBeVisible();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '06-capacity-live.png'), fullPage: true });
  await page.locator('iqra-admin-capacity').getByRole('button', { name: 'Neon', exact: true }).click();
  await expect(page.locator('.provider-card')).toHaveCount(1);
  await page.locator('iqra-admin-capacity').getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('button', { name: 'Monthly cost', exact: true }).click();
  await page.getByRole('heading', { name: 'Monthly infrastructure cost', exact: true }).waitFor();
  assert.equal(await page.getByText('Domain', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Revenue comparison').count(), 0);

  // Protection hub: 2 consolidated tabs (Affected accounts + Limit analysis & fit).
  await sidebar.getByRole('button', { name: /Protection/ }).click();
  await page.getByRole('heading', { name: 'Protection', exact: true }).waitFor();
  await expect(page.getByRole('button', { name: /Suspended accounts/ }).locator('strong')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Restricted accounts queue', exact: true })).toBeVisible();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '04-protection.png'), fullPage: true });
  await page.getByRole('button', { name: 'Limit analysis & fit', exact: true }).click();
  assert.equal(usageReportWrites, 0);
  await page.getByRole('button', { name: /Run report/ }).click();
  await page.getByRole('button', { name: 'Daily upload', exact: true }).waitFor();
  assert.equal(usageReportWrites, 1);
  // Clicking a limit name opens the Limit Detail modal.
  await page.getByRole('button', { name: 'Daily upload', exact: true }).click();
  await expect(page.locator('iqra-admin-protection').getByRole('dialog')).toBeVisible();
  await page.locator('iqra-admin-protection').getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '04b-limit-analysis.png'), fullPage: true });
  await page.getByRole('button', { name: 'Affected accounts', exact: true }).click();
  await page.getByRole('button', { name: /Recorded denials/ }).click();
  await expect(page.getByRole('heading', { name: 'Readers', exact: true })).toBeVisible();
  await page.locator('main > div > iqra-admin-customers').getByRole('button', { name: 'More filters', exact: true }).waitFor();
  await expect(page.locator('main > div > iqra-admin-customers').getByLabel('Usage limit reached')).toHaveValue('books.up.bytesPerDay');
  await page.locator('main > div > iqra-admin-customers').getByRole('button', { name: 'Clear filter', exact: true }).click();

  // Readers list (no dead "On demand" column, clean single action) and Reader 360 Modal Drawer popup.
  await sidebar.getByRole('button', { name: 'Readers', exact: true }).click();
  await page.getByRole('heading', { name: 'Readers', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Reporting period').isVisible(), false);
  const customers = page.locator('main > div > iqra-admin-customers');
  await customers.getByText('o•••@example.com', { exact: true }).waitFor();
  assert.equal(await customers.getByText('On demand', { exact: true }).count(), 0);
  await expect(customers.getByLabel('Rows per page')).toHaveValue('10');
  const customerPages = customers.getByRole('navigation', { name: 'Page navigation' });
  await customers.getByLabel('Go to page').fill('2');
  await customers.getByRole('button', { name: 'Go', exact: true }).click();
  await customers.getByText('t•••@example.com', { exact: true }).waitFor();
  await customerPages.getByRole('button', { name: 'Previous' }).click();
  await customers.getByText('o•••@example.com', { exact: true }).waitFor();
  await customers.getByRole('row').filter({hasText:'o•••@example.com'}).getByRole('button', { name: 'View account' }).click();
  const r360 = customers.locator('iqra-customer-private-details');
  await expect(customers.getByRole('dialog')).toBeVisible();
  await r360.getByRole('button', { name: 'Timeline', exact: true }).waitFor();
  await r360.getByRole('button', { name: 'Usage vs limits', exact: true }).click();
  await r360.getByText('Usage vs plan defaults', { exact: true }).waitFor();
  await r360.getByRole('button', { name: 'Recent errors', exact: true }).click();
  await r360.getByText('429 limit_exceeded', { exact: true }).waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '03-readers-r360-errors.png') });
  await r360.getByRole('button', { name: 'Billing', exact: true }).click();
  await r360.getByText('Live billing not connected', { exact: true }).waitFor();
  await r360.getByRole('button', { name: 'Actions', exact: true }).click();
  await r360.getByText('Suspension & status', { exact: true }).waitFor();
  await customers.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(customers.getByRole('dialog')).toBeHidden();
  // Verify Subscriptions tab inside Growth & revenue renders stored subscription records.
  await sidebar.getByRole('button', { name: /Growth & revenue/ }).click();
  await page.getByRole('button', { name: 'Subscriptions', exact: true }).click();
  const subCustomers = page.locator('iqra-admin-reports iqra-admin-customers');
  await subCustomers.getByRole('table').getByText('manual', { exact: true }).waitFor();

  // Settings: Profiles, Team & roles, Advanced settings multi-plan matrix + sticky pending bar, Feature switches table, Plans CRUD.
  await sidebar.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('heading', { name: 'Settings profiles', exact: true }).waitFor();
  assert.equal(settingsReads, 1);
  await page.getByRole('button', { name: 'Save current as profile', exact: true }).click();
  await page.getByLabel('Arabic name').fill('ملف اختبار');
  await page.getByLabel('English name').fill('Smoke profile');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await page.getByText('Smoke profile', { exact: true }).waitFor();
  const smokeCard = page.locator('.profile-card').filter({ hasText: 'Smoke profile' });
  await smokeCard.locator('.action-menu summary').click();
  await expect(smokeCard.getByRole('menuitem', { name: 'Update from current', exact: true })).toBeVisible();
  await smokeCard.locator('.action-menu summary').click();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '07a-settings-profiles.png'), fullPage: true });
  await page.getByRole('button', { name: 'Team & roles', exact: true }).click();
  await page.getByRole('heading', { name: 'Team & roles', exact: true }).waitFor();
  await expect(page.getByText('support@example.com', { exact: true })).toBeVisible();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '07d-team-live.png'), fullPage: true });
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  const balancedCard = page.locator('.profile-card').filter({ hasText: 'Balanced' });
  await balancedCard.getByRole('button', { name: 'Preview & apply', exact: true }).click();
  await page.getByRole('heading', { name: /Preview profile: Balanced/ }).waitFor();
  await page.getByRole('button', { name: 'Close preview', exact: true }).click();

  await page.getByRole('button', { name: 'Advanced settings', exact: true }).click();
  const leaseFree = page.locator('#free-sync\\.lease\\.sec');
  const leaseSub = page.locator('#subscriber-sync\\.lease\\.sec');
  await leaseFree.waitFor();
  assert.equal(await leaseFree.inputValue(), '30');
  assert.equal(await leaseSub.inputValue(), '30');
  await page.getByLabel('Search setting', { exact: true }).fill('sync.lease.sec');
  await expect(leaseFree).toBeVisible();
  await page.getByLabel('Search setting', { exact: true }).fill('');
  await leaseFree.fill('301');
  await page.getByText('Enter a value from 1 to 300.').waitFor();
  await expect(page.getByRole('button', { name: 'Review & save', exact: true })).toBeDisabled();
  await leaseFree.fill('3');
  await page.locator('#free-sync\\.shard\\.maxBytes').fill('2.097152');
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '07b-settings-advanced.png') });
  await page.getByRole('button', { name: 'Review & save', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Save changes' }).isDisabled(), true);
  await page.getByLabel('Reason for changes').fill('Synthetic local verification');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Settings saved.').waitFor();
  assert.deepEqual(saved, [{ reason: 'Synthetic local verification', limits: {
    free: { 'sync.lease.sec': 3, 'sync.shard.maxBytes': 2097152 },
  } }]);
  await page.reload();
  await sidebar.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Advanced settings', exact: true }).click();
  await leaseFree.waitFor();
  assert.equal(await leaseFree.inputValue(), '3');
  assert.equal(await leaseSub.inputValue(), '30');
  assert.equal(await page.locator('#subscriber-sync\\.live\\.maxSocketsPerReader').inputValue(), '10');
  assert.equal(await page.locator('#free-sync\\.live\\.maxSocketsPerReader').inputValue(), '2');
  assert.equal(await page.locator('#subscriber-session\\.maxDevices').inputValue(), '10');
  assert.equal(await page.locator('#free-session\\.maxDevices').inputValue(), '5');
  assert.equal(await page.locator('#subscriber-books\\.down\\.bytesPerDay').inputValue(), '1500');

  await page.getByRole('button', { name: 'Feature switches', exact: true }).click();
  await page.getByText('Impact when disabled', { exact: true }).waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '07c-settings-switches.png'), fullPage: true });
  await page.getByRole('switch', { name: 'Data sync', exact: true }).uncheck({ force: true });
  await page.getByRole('button', { name: 'Review & save', exact: true }).click();
  await page.getByLabel('Reason for changes').fill('Synthetic switch verification');
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await page.getByLabel(/Type OFF to confirm/).fill('OFF');
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Settings saved.').waitFor();
  assert.deepEqual(saved[1], { reason: 'Synthetic switch verification', switches: { 'sync.enabled': false } });

  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Add plan' }).count(), 0);
  catalogAvailable = true;
  await page.getByRole('button', { name: 'Refresh plans' }).click();
  await page.getByText(/catalog is read-only/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Add plan' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Disable', exact: true }).count(), 0);
  catalog.writable = true;
  await page.getByRole('button', { name: 'Refresh plans' }).click();
  const subscribe = page.locator('.plan').filter({ hasText: 'Subscriber' });
  await page.getByRole('button', { name: 'Add plan' }).waitFor();
  assert.equal(await subscribe.getByRole('button', { name: 'Remove' }).count(), 0);
  assert.equal(await subscribe.getByRole('button', { name: 'Disable' }).count(), 0);
  const confirm = async () => {
    await page.getByLabel('Reason for plan change').fill('Synthetic plan verification');
    await page.getByRole('button', { name: 'Confirm plan change' }).click();
    await page.getByRole('heading', { name: 'Review plan change' }).waitFor({ state: 'hidden' });
  };
  for (const [code, arabic, english] of [['plus', 'بلس', 'Plus'], ['premium', 'بريميوم', 'Premium']]) {
    await page.getByRole('button', { name: 'Add plan' }).click();
    await page.getByLabel('Plan code').fill(code);
    await page.getByLabel('Arabic name').fill(arabic);
    await page.getByLabel('English name').fill(english);
    await confirm();
    await page.getByText(english, { exact: true }).waitFor();
  }
  const plus = page.locator('.plan').filter({ hasText: 'Plus' });
  await plus.getByRole('button', { name: 'Edit limits' }).click();
  const leasePlus = page.locator('#plus-sync\\.lease\\.sec');
  await leasePlus.fill('4');
  await page.getByRole('button', { name: 'Review & save', exact: true }).click();
  await page.getByLabel('Reason for changes').fill('Independent quota');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForFunction(() => document.querySelector('#plus-sync\\.lease\\.sec')?.disabled === false);
  assert.equal(state.limits.plus['sync.lease.sec'], 4);
  assert.equal(state.limits.premium['sync.lease.sec'], 30);
  assert.equal(state.limits.free['sync.lease.sec'], 3);

  await page.getByRole('button', { name: 'العربية' }).click();
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  await page.evaluate(() => document.fonts.ready);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '08-ar-settings.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '09-ar-mobile.png') });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByText(/مهلة حجز العملية قبل إمكان إعادة المحاولة/).waitFor();
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Audit log', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Action type', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  await plus.getByRole('button', { name: 'Rename' }).click();
  await page.getByLabel('English name').fill('Reader Plus');
  await confirm();
  await plus.getByRole('button', { name: 'Disable' }).click();
  await confirm();
  await plus.getByText(/Disabled/).waitFor();
  await plus.getByRole('button', { name: 'Enable' }).click();
  await confirm();
  await plus.getByRole('button', { name: 'Remove' }).click();
  await page.getByLabel('Confirm removal').check();
  await confirm();
  await plus.waitFor({ state: 'hidden' });
  assert.deepEqual(planChanges.map(change => change.method), ['POST', 'POST', 'PUT', 'PATCH', 'PATCH', 'PATCH', 'DELETE']);

  await sidebar.getByRole('button', { name: /Messages/ }).click();
  await page.getByRole('button', { name: 'Reply policy', exact: true }).click();
  const policy = page.locator('iqra-support-policy');
  const hourly = policy.getByLabel('Maximum per hour');
  const daily = policy.getByLabel('Maximum per day');
  const savePolicy = policy.getByRole('button', { name: 'Save support limits' });
  await hourly.fill('6');
  await policy.getByText('The hourly limit must be at most the daily limit.').waitFor();
  assert.equal(await savePolicy.isDisabled(), true);
  await daily.fill('8');
  await policy.getByLabel('Reason for change').fill('Synthetic support quota change');
  await savePolicy.click();
  await policy.getByText('Another edit changed these limits.', { exact: false }).waitFor();
  assert.equal(await daily.inputValue(), '8');
  await policy.getByRole('button', { name: 'Load latest limits' }).click();
  await policy.getByText('Review the latest settings below', { exact: false }).waitFor();
  assert.equal(await daily.inputValue(), '8');
  await savePolicy.click();
  await policy.getByText('Support limits saved.').waitFor();
  assert.deepEqual(supportPolicyWrites, [{
    revision: 1, reason: 'Synthetic support quota change', cooldownSeconds: 60, perHour: 6, perDay: 8,
  }]);
  await page.getByRole('button', { name: 'Inbox', exact: true }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.locator('.ticket-card').filter({ hasText: '#123' }).waitFor();
  await page.getByLabel('Type', { exact: true }).selectOption('idea');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByText('No tickets match these filters.').waitFor();
  await page.getByLabel('Type', { exact: true }).selectOption('bug');
  await page.getByLabel('Reference', { exact: true }).fill('123');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.locator('.ticket-card').filter({ hasText: '#123' }).click();
  await page.locator('.device-strip summary').click();
  await page.locator('iqra-admin-support').getByText('2.0.0', { exact: true }).waitFor();
  assert.equal(customerReads, 0);
  await page.getByRole('button', { name: 'Reader info', exact: true }).click();
  await page.locator('iqra-ticket-customer').getByText('ecbe1982-6c92-4262-97b6-87d423140770', { exact: true }).first().waitFor();
  assert.equal(customerReads, 1);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '02-messages-reader-popup.png') });
  await page.locator('iqra-admin-support').getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByLabel('Update status').selectOption('needs_details');
  assert.equal(await page.getByRole('button', { name: 'Save ticket update' }).isDisabled(), true);
  await page.getByLabel('Private reply').fill('Can you confirm this still happens?');
  await page.getByRole('button', { name: 'Save ticket update' }).click();
  await page.getByText('Another update was recorded.', { exact: false }).waitFor();
  assert.equal(await page.getByLabel('Private reply').inputValue(), 'Can you confirm this still happens?');
  await page.getByRole('button', { name: 'Reload ticket' }).click();
  await page.getByText('Latest ticket loaded.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Save ticket update' }).click();
  await page.getByText('Update saved.', { exact: true }).waitFor();
  await page.getByText('Can you confirm this still happens?', { exact: true }).waitFor();
  assert.deepEqual(supportChanges, [{ revision: 2, status: 'needs_details', body: 'Can you confirm this still happens?' }]);

  await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
  await page.getByText('Campaign drafts are unavailable on this server.').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Save draft' }).count(), 0);
  campaignsAvailable = true;
  await page.getByRole('button', { name: 'Refresh campaigns' }).click();
  await page.getByLabel('Arabic title').fill('ع'.repeat(61));
  await page.getByLabel('Arabic message').fill('اكتشف طريقة أسهل لتنظيم مكتبتك.');
  await page.getByLabel('English title').fill('New in Iqra');
  await page.getByRole('button', { name: 'English preview' }).click();
  await page.locator('.notification-preview').getByText('New in Iqra', { exact: true }).waitFor();
  await page.getByLabel('English message').fill('Find a simpler way to organize your library.');
  assert.equal(await page.getByRole('button', { name: 'Save draft' }).isDisabled(), true);
  await page.getByLabel('Arabic title').fill('جديد في اقرأ');
  await page.getByLabel('Audience plan', { exact: true }).selectOption('premium');
  await page.getByLabel('Channel', { exact: true }).selectOption('both');
  await page.getByLabel('Account age', { exact: true }).selectOption('at_least_30_days');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Draft saved.').waitFor();
  await page.getByRole('button', { name: 'Preview audience' }).click();
  await page.getByText('2200 matching accounts').waitFor();
  await page.getByText('Estimated delivery is unavailable.').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Send/ }).count(), 0);
  await page.getByLabel('English title').fill('Library updates');
  assert.equal(await page.getByRole('button', { name: 'Preview audience' }).isDisabled(), true);
  assert.equal(await page.getByText('2200 matching accounts').count(), 0);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Draft saved.').waitFor();
  assert.deepEqual(campaignRequests.map(({ method, patch }) => ({ method, patch })), [
    { method: 'POST', patch: { titleAr: 'جديد في اقرأ', bodyAr: 'اكتشف طريقة أسهل لتنظيم مكتبتك.',
      titleEn: 'New in Iqra', bodyEn: 'Find a simpler way to organize your library.',
      channel: 'both', planCode: 'premium', accountAge: 'at_least_30_days', destination: 'library' } },
    { method: 'POST', patch: { revision: 1 } },
    { method: 'PUT', patch: { revision: 1, titleAr: 'جديد في اقرأ', bodyAr: 'اكتشف طريقة أسهل لتنظيم مكتبتك.',
      titleEn: 'Library updates', bodyEn: 'Find a simpler way to organize your library.',
      channel: 'both', planCode: 'premium', accountAge: 'at_least_30_days', destination: 'library' } },
  ]);
  await page.getByLabel('Audience plan', { exact: true }).selectOption('');
  await page.getByLabel('Account age', { exact: true }).selectOption('all');
  await page.getByLabel('Channel', { exact: true }).selectOption('in_app');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Draft saved.').waitFor();
  await page.getByRole('button', { name: 'Preview audience' }).click();
  await page.getByText('25 eligible for an in-app message').waitFor();
  await page.getByRole('button', { name: 'Review send' }).click();
  const send = page.getByRole('button', { name: 'Send in-app message' });
  assert.equal(await send.isDisabled(), true);
  await page.getByLabel('I confirm sending to all eligible readers.').check();
  await send.click();
  await page.getByText('Added to 23 reader inboxes.').waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '02b-campaigns.png'), fullPage: true });
  assert.equal(campaignRequests.filter(item => item.path.endsWith('/send')).length, 1);
  catalog.plans.push(...Array.from({ length: 14 }, (_, index) => ({
    code: 'fixture_' + (index + 1), nameEn: 'Fixture ' + (index + 1), nameAr: 'اختبار ' + (index + 1),
    active: true, accounts: 0, archiveBlocked: false,
  })));
  await sidebar.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh plans' }).click();
  const paging = page.getByRole('navigation', { name: 'Page navigation' });
  await paging.getByRole('button', { name: 'Page 2', exact: true }).click();
  await expect(paging.getByRole('button', { name: 'Page 2', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByLabel('Go to page').fill('4');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(paging.getByRole('button', { name: 'Page 4', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByLabel('Rows per page').selectOption('25');
  await paging.waitFor({ state: 'hidden' });
  await expect(page.locator('.plans-card .plan')).toHaveCount(catalog.plans.length);
  // Verify Today health alert -> Capacity Service health drill-down
  await sidebar.getByRole('button', { name: /Today/ }).click();
  await page.getByText('2 failed ingest event(s) in dead-letter queue (24h)').waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '10-today-health-alert.png'), fullPage: true });
  await page.getByRole('button', { name: 'Inspect health', exact: true }).click();
  await page.getByRole('heading', { name: 'Operational health summary' }).waitFor();
  await page.getByText('iqra-gateway-dev', { exact: true }).waitFor();
  await page.getByText('Workers daily requests (7d)').waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '11-capacity-health-en.png'), fullPage: true });

  // Verify GA4 Product Health Hub tabs (now default tab in Growth & revenue)
  await sidebar.getByRole('button', { name: /Growth/ }).click();
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await page.getByText('Activation funnel (28d)').waitFor();
  await page.getByText('Reading depth (28d)').waitFor();
  await page.getByText('Active users trend (14d)').waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '12-ga4-overview-en.png'), fullPage: true });
  await page.getByRole('button', { name: 'Operations health', exact: true }).click();
  await page.getByText('Manual sync', { exact: true }).waitFor();
  await page.getByText('Affected users', { exact: true }).waitFor();
  await page.getByText('Background only', { exact: true }).waitFor();
  await page.getByText('95%').waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '13-ga4-operations-en.png'), fullPage: true });
  await page.getByRole('button', { name: '7d', exact: true }).click();
  await page.getByText('Reader operations success & failures (7d)').waitFor();
  await page.getByRole('button', { name: '28d', exact: true }).click();
  await page.getByText('Reader operations success & failures (28d)').waitFor();
  await page.getByRole('button', { name: 'Feature adoption', exact: true }).click();
  await page.getByText('Highlights', { exact: true }).waitFor();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '14-ga4-features-en.png'), fullPage: true });

  // Verify Arabic RTL & 390px mobile zero horizontal overflow on new views & zero "لقطة" wording
  await page.getByRole('button', { name: 'العربية', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText('تبنّي الميزات (28 يومًا)').waitFor();
  assert.equal(await page.evaluate(() => document.body.innerText.includes('لقطة')), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '15-ga4-ar-mobile.png'), fullPage: true });

  await page.setViewportSize({ width: 1440, height: 900 });
  await sidebar.getByRole('button', { name: /السعة والتكلفة/ }).click();
  await page.getByRole('button', { name: /صحة الخدمات/ }).click();
  await page.getByText('ملخص صحة الخدمات').waitFor();
  assert.equal(await page.evaluate(() => document.body.innerText.includes('لقطة')), false);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '16-capacity-health-ar.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '17-capacity-health-ar-mobile.png'), fullPage: true });

  // Verify Campaigns 2x2 grid & Reader 360 RTL revealed email zero overflow
  await page.setViewportSize({ width: 1440, height: 900 });
  await sidebar.getByRole('button', { name: /الرسائل/ }).click();
  await page.getByRole('button', { name: 'حملات الإشعارات', exact: true }).click();
  await expect(page.locator('.campaign-filters')).toBeVisible();
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '18-campaigns-ar.png'), fullPage: true });

  await sidebar.getByRole('button', { name: /القرّاء/ }).click();
  await page.locator('main > div > iqra-admin-customers').getByRole('row').filter({ hasText: 'o•••@example.com' }).getByRole('button', { name: 'ملف القارئ' }).click();
  await page.getByRole('button', { name: 'إظهار البريد', exact: true }).click();
  await page.getByRole('button', { name: /تأكيد الإظهار/ }).click();
  const modalBody = page.locator('main > div > iqra-admin-customers .modal-body');
  await modalBody.getByRole('button', { name: 'إخفاء', exact: true }).waitFor();
  assert.equal(await modalBody.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, '19-reader360-email-ar.png') });

  console.log('Admin V4.1 polish, MB editing, GA4 time range, affected users, Campaigns grid, Reader 360 RTL email, and zero-snapshot wording passed.');
} finally {
  await browser?.close();
  server.close();
}
