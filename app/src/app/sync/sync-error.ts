import { COPY } from '../ui/copy';
import { DriveQuotaError, DriveTimeoutError, DriveTransientError } from './drive-adapter';

/**
 * What the reader sees when a sync step fails. Raw Drive errors (status codes, upload session details) stay in the
 * console; every message says the changes are still saved on this device.
 */
export function syncErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return COPY.sync.failed;
  if (error instanceof DriveQuotaError) return COPY.sync.driveFull;
  if (error instanceof DriveTimeoutError) return COPY.sync.slow;
  if (error instanceof DriveTransientError) return COPY.sync.busy;
  if (error instanceof TypeError || (typeof navigator !== 'undefined' && navigator.onLine === false)) return COPY.sync.network;
  return COPY.sync.failed;
}
