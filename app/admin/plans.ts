export type PlanEntry = {
  code: string;
  nameAr: string;
  nameEn: string;
  active: boolean;
  accounts: number;
  archiveBlocked: boolean;
};

export type PlanCatalog = { revision: number; writable: boolean; plans: PlanEntry[] };
export type PlanOperation =
  | { kind: 'create'; code: string; nameAr: string; nameEn: string; templateCode: string }
  | { kind: 'rename'; code: string; nameAr: string; nameEn: string }
  | { kind: 'toggle'; code: string; active: boolean }
  | { kind: 'archive'; code: string };

export const legacyPlans: PlanEntry[] = [
  { code: 'free', nameAr: 'المجانية', nameEn: 'Free', active: true, accounts: 0, archiveBlocked: true },
  { code: 'subscriber', nameAr: 'المشتركون', nameEn: 'Subscriber', active: true, accounts: 0, archiveBlocked: true },
];

const reservedCodes = new Set(['constructor', 'prototype', '__proto__']);
export function validPlanCode(code: string): boolean {
  return /^[a-z][a-z0-9_]{1,39}$/.test(code) && !reservedCodes.has(code);
}

export function validPlanName(name: string): boolean {
  const normalized = name.trim().normalize('NFC');
  const length = Array.from(normalized).length;
  return length >= 1 && length <= 40 && !/[\p{Cc}\u2028\u2029]/u.test(normalized);
}

export class AdminRequestError extends Error {
  constructor(readonly status: number) { super(String(status)); }
}

export async function getPlans(): Promise<PlanCatalog | null> {
  const response = await fetch('/admin/plans', { credentials: 'same-origin', cache: 'no-store' });
  if (response.status === 404 || response.status === 501) return null;
  if (!response.ok) throw new AdminRequestError(response.status);
  const data = await response.json() as PlanCatalog | null;
  if (!data || !Number.isSafeInteger(data.revision) || data.revision < 0 || typeof data.writable !== 'boolean' || !Array.isArray(data.plans)
    || !data.plans.some(plan => plan.code === 'free') || new Set(data.plans.map(plan => plan.code)).size !== data.plans.length
    || data.plans.some(plan => !validPlanCode(plan.code) || !validPlanName(plan.nameAr) || !validPlanName(plan.nameEn)
      || typeof plan.active !== 'boolean' || !Number.isSafeInteger(plan.accounts) || plan.accounts < 0
      || typeof plan.archiveBlocked !== 'boolean')) {
    throw new AdminRequestError(502);
  }
  return data;
}

export async function mutatePlan(operation: PlanOperation, revision: number, reason: string, key: string) {
  const url = '/admin/plans' + (operation.kind === 'create' ? '' : '/' + encodeURIComponent(operation.code));
  const fields = { reason, revision };
  let request: RequestInit;
  switch (operation.kind) {
    case 'create':
      request = { method: 'POST', body: JSON.stringify({ ...fields, code: operation.code, nameAr: operation.nameAr, nameEn: operation.nameEn, templateCode: operation.templateCode }) };
      break;
    case 'rename':
      request = { method: 'PATCH', body: JSON.stringify({ ...fields, nameAr: operation.nameAr, nameEn: operation.nameEn }) };
      break;
    case 'toggle':
      request = { method: 'PATCH', body: JSON.stringify({ ...fields, active: operation.active }) };
      break;
    case 'archive':
      request = { method: 'DELETE', body: JSON.stringify({ ...fields, confirmed: true }) };
      break;
  }
  const response = await fetch(url, { ...request, credentials: 'same-origin', headers: {
    'Content-Type': 'application/json', 'Idempotency-Key': key,
  } });
  if (!response.ok) throw new AdminRequestError(response.status);
  return response.status === 202;
}

export async function savePlanLimits(code: string, limits: Readonly<Record<string, number | number[]>>, revision: number, reason: string, key: string) {
  const response = await fetch('/admin/plans/' + encodeURIComponent(code) + '/limits', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ limits, revision, reason }),
  });
  if (!response.ok) throw new AdminRequestError(response.status);
  return response.status === 202;
}
