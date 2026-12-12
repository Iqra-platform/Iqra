declare const IQRA_DEV_GATEWAY_CLIENT_ID: string | undefined;

export const DEV_GATEWAY_CHECK = {
  appOrigin: 'https://develop-iqra.ibrahim0diab.workers.dev',
  apiOrigin: 'https://iqra-gateway-dev.ibrahim0diab.workers.dev',
  clientId: typeof IQRA_DEV_GATEWAY_CLIENT_ID === 'string' ? IQRA_DEV_GATEWAY_CLIENT_ID : '',
} as const;

export function canOpenGatewayCheck(dev: boolean, origin: string, clientId = DEV_GATEWAY_CHECK.clientId) {
  return dev && origin === DEV_GATEWAY_CHECK.appOrigin && clientId.length > 0;
}
