export interface GatewayCapabilities {
  plan: string | null;
  maxDevices: number | null;
  maxSocketsPerReader: number;
  liveSwitch: boolean;
  devices: { sid: string; platform: string; lastUsedAt: number; current: boolean }[];
}

/** Older Gateway versions may omit any capability. Only explicit socket entitlement enables live sync. */
export function gatewayCapabilities(value: unknown): GatewayCapabilities {
  const view = value as { plan?: unknown; limits?: Record<string, unknown>; devices?: unknown } | null;
  const limit = (key: string, min: number, max: number): number | null => {
    const value = view?.limits?.[key];
    return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
  };
  const devices = Array.isArray(view?.devices) ? view.devices.filter(device =>
    device && typeof device.sid === 'string' && typeof device.platform === 'string' &&
    typeof device.lastUsedAt === 'number' && Number.isFinite(new Date(device.lastUsedAt).getTime()) && typeof device.current === 'boolean') : [];
  return {
    plan: typeof view?.plan === 'string' ? view.plan : null,
    maxDevices: limit('session.maxDevices', 1, 20),
    maxSocketsPerReader: limit('sync.live.maxSocketsPerReader', 0, 20) ?? 0,
    liveSwitch: view?.limits?.['sync.live.switch'] === true,
    devices,
  };
}

export async function isRevokedSession(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  try { return (await response.clone().json())?.error === 'session_revoked'; }
  catch { return false; }
}

export async function isConsentRequired(response: Response): Promise<boolean> {
  if (response.status !== 403 && response.status !== 401) return false;
  try {
    const error = (await response.clone().json())?.error;
    return response.status === 403
      ? error === 'consent_required' || error === 'reauth_required'
      : error === 'reauth_required';
  } catch {
    return false;
  }
}
