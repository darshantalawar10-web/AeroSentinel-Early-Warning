import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';

export type TelemetryOrigin = 'real' | 'cached' | 'unavailable';

export interface OpenSkyFlightTelemetry {
  callsign: string;
  icao24: string;
  lat: number | null;
  lng: number | null;
  altitudeFt: number | null;
  speedKts: number | null;
  onGround: boolean;
  lastContactUnix: number;
}

export interface OpenSkyTelemetryRecord {
  callsign: string | null;
  icao24: string;
  latitude: number | null;
  longitude: number | null;
  altitudeFt: number | null;
  speedKts: number | null;
  onGround: boolean | null;
  positionTimeUnix: number | null;
  lastContactUnix: number | null;
}

export interface OpenSkySnapshot {
  origin: TelemetryOrigin;
  fetchedAt: string | null;
  statesByCallsign: Map<string, OpenSkyFlightTelemetry>;
  telemetryRecords: OpenSkyTelemetryRecord[];
}

const CACHE_TTL_MS = 120 * 1000;
let cachedSnapshot: {
  expiresAt: number;
  statesByCallsign: Map<string, OpenSkyFlightTelemetry>;
  telemetryRecords: OpenSkyTelemetryRecord[];
  fetchedAt: string;
} | null = null;

export function clearOpenSkyCache(): void {
  cachedSnapshot = null;
}

function normalizeCallsign(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
}

export async function fetchOpenSkyTelemetry(
  fetchImpl: typeof fetch = fetch
): Promise<OpenSkySnapshot> {
  const now = Date.now();
  if (cachedSnapshot && cachedSnapshot.expiresAt > now) {
    return {
      origin: 'cached',
      fetchedAt: cachedSnapshot.fetchedAt,
      statesByCallsign: cachedSnapshot.statesByCallsign,
      telemetryRecords: cachedSnapshot.telemetryRecords,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);

  try {
    const url = new URL(`${env.OPENSKY_BASE_URL.replace(/\/+$/, '')}/states/all`);
    url.searchParams.set('lamin', String(env.OPENSKY_LAMIN));
    url.searchParams.set('lomin', String(env.OPENSKY_LOMIN));
    url.searchParams.set('lamax', String(env.OPENSKY_LAMAX));
    url.searchParams.set('lomax', String(env.OPENSKY_LOMAX));
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`OpenSky HTTP ${response.status}`);
    }

    const body = (await response.json()) as { time?: number; states?: unknown[][] | null };
    const map = new Map<string, OpenSkyFlightTelemetry>();
    const telemetryRecords: OpenSkyTelemetryRecord[] = [];

    for (const row of body.states ?? []) {
      const icao24 = typeof row[0] === 'string' ? row[0] : '';
      const rawCallsign = typeof row[1] === 'string' ? row[1].trim() : '';
      const callsign = normalizeCallsign(row[1]);

      const lng = typeof row[5] === 'number' ? row[5] : null;
      const lat = typeof row[6] === 'number' ? row[6] : null;
      const baroAltM = typeof row[7] === 'number' ? row[7] : null;
      const onGround = typeof row[8] === 'boolean' ? row[8] : null;
      const velocityMs = typeof row[9] === 'number' ? row[9] : null;
      const positionTimeUnix = typeof row[3] === 'number' ? row[3] : null;
      const lastContactUnix = typeof row[4] === 'number' ? row[4] : null;
      const altitudeFt = baroAltM !== null ? Math.round(baroAltM * 3.28084) : null;
      const speedKts = velocityMs !== null ? Math.round(velocityMs * 1.94384) : null;

      if (icao24) {
        telemetryRecords.push({
          callsign: rawCallsign || null,
          icao24,
          latitude: lat,
          longitude: lng,
          altitudeFt,
          speedKts,
          onGround,
          positionTimeUnix,
          lastContactUnix,
        });
      }

      if (!callsign) continue;

      map.set(callsign, {
        callsign,
        icao24,
        lat,
        lng,
        altitudeFt,
        speedKts,
        onGround: Boolean(row[8]),
        lastContactUnix: lastContactUnix ?? Math.floor(now / 1000),
      });
    }

    const fetchedAt = new Date().toISOString();
    cachedSnapshot = {
      expiresAt: now + CACHE_TTL_MS,
      statesByCallsign: map,
      telemetryRecords,
      fetchedAt,
    };

    return {
      origin: 'real',
      fetchedAt,
      statesByCallsign: map,
      telemetryRecords,
    };
  } catch (err) {
    logger.warn('OpenSky live adapter unavailable', {
      error: err instanceof Error ? err.message : String(err),
    });

    return {
      origin: 'unavailable',
      fetchedAt: cachedSnapshot?.fetchedAt ?? null,
      statesByCallsign: new Map<string, OpenSkyFlightTelemetry>(),
      telemetryRecords: [],
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function matchOpenSkyCallsign(
  snapshot: OpenSkySnapshot,
  flightNumber: string
): OpenSkyFlightTelemetry | undefined {
  const normalized = flightNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return snapshot.statesByCallsign.get(normalized);
}
