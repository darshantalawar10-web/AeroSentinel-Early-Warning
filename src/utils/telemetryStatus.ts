import type { LiveTelemetryResponse } from '@/src/services/models';

export type OpenSkyDisplayStatus = LiveTelemetryResponse['status'] | 'Retrieving';

export function getOpenSkyStatusLabel(status: OpenSkyDisplayStatus): string {
  switch (status) {
    case 'live':
      return 'Live response';
    case 'cached':
      return 'Cached response';
    case 'empty':
      return 'Empty response';
    case 'unavailable':
      return 'Unavailable';
    case 'Retrieving':
      return 'Retrieving';
  }
}

export function preserveLastSuccessfulFetchTimestamp(
  previousTimestamp: string | null,
  responseTimestamp: string | null
): string | null {
  return responseTimestamp && Number.isFinite(Date.parse(responseTimestamp))
    ? responseTimestamp
    : previousTimestamp;
}

export function getTelemetryAgeLabel(
  timestamp: string | null,
  nowMs = Date.now()
): string | null {
  if (!timestamp) return null;
  const timestampMs = Date.parse(timestamp);
  if (!Number.isFinite(timestampMs) || timestampMs > nowMs) return null;

  const minutes = Math.floor((nowMs - timestampMs) / 60_000);
  if (minutes < 1) return 'Updated less than a minute ago';
  return `Updated ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
}
