import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAllowedFrontendOrigins } from '../src/config/env.js';
import { signAccessToken } from '../src/middleware/auth.js';
import { clearOpenSkyCache, fetchOpenSkyTelemetry } from '../src/services/external/opensky.adapter.js';

const mockFlightFindMany = vi.fn();
const mockFlightCount = vi.fn();
const mockFlightFindFirst = vi.fn();
const mockRiskFindMany = vi.fn();
const mockAirportFindMany = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    airport: { findMany: mockAirportFindMany },
    flight: {
      findMany: mockFlightFindMany,
      count: mockFlightCount,
      findFirst: mockFlightFindFirst,
    },
    riskAlert: {
      findMany: mockRiskFindMany,
    },
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

const sampleFlightRow = {
  id: 'FLT-1001',
  flightNumber: 'AS-104',
  airline: 'AeroSentinel Air',
  originCode: 'EGLL',
  destinationCode: 'KJFK',
  scheduledDeparture: new Date('2026-11-30T03:00:00Z'),
  scheduledArrival: new Date('2026-11-30T10:15:00Z'),
  estimatedDeparture: new Date('2026-11-30T03:15:00Z'),
  estimatedArrival: new Date('2026-11-30T10:55:00Z'),
  status: 'delayed',
  delayMinutes: 40,
  aircraftType: 'B777-300ER',
  gateAssigned: 'A04',
  tailNumber: 'N774AS',
  route: [
    [51.47, -0.4543],
    [40.6413, -73.7781],
  ],
  altitudeFt: 36000,
  speedKts: 485,
  passengers: 312,
  dataOrigin: 'simulated',
  updatedAt: new Date('2026-11-30T10:00:00Z'),
};

describe('Stage 5 Airports, Flights & OpenSky Adapter', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-op',
    email: 'operator@aerosentinel.ops',
    name: 'M. Kowalski',
    role: 'operator',
    desk: 'Dispatch',
  });

  beforeEach(() => {
    vi.unstubAllGlobals();
    mockFlightFindMany.mockReset();
    mockFlightCount.mockReset();
    mockFlightFindFirst.mockReset();
    mockRiskFindMany.mockReset();
    mockAirportFindMany.mockReset();
    clearOpenSkyCache();
  });

  it('adds loopback CORS aliases only outside production', () => {
    expect(getAllowedFrontendOrigins('http://localhost:3000', 'development')).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
    expect(getAllowedFrontendOrigins('http://localhost:3000', 'production')).toEqual([
      'http://localhost:3000',
    ]);
  });

  it('requires JWT auth on /api/flights and /api/airports', async () => {
    const fRes = await request(app).get('/api/flights');
    const aRes = await request(app).get('/api/airports');
    const liveRes = await request(app).get('/api/flights/live');
    expect(fRes.status).toBe(401);
    expect(aRes.status).toBe(401);
    expect(liveRes.status).toBe(401);
  });

  it('allows the configured localhost aliases for browser preflight requests', async () => {
    const res = await request(app)
      .options('/api/airports')
      .set('Origin', 'http://127.0.0.1:3000')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://127.0.0.1:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('returns only airport rows from the database, including a valid empty result', async () => {
    const airports = [
      {
        code: 'VABB',
        iata: 'BOM',
        name: 'Chhatrapati Shivaji Maharaj International',
        city: 'Mumbai',
        country: 'India',
        lat: 19.0896,
        lng: 72.8656,
        timezone: 'Asia/Kolkata',
        activeRunways: ['09/27'],
      },
    ];
    mockAirportFindMany.mockResolvedValueOnce(airports);

    const populated = await request(app)
      .get('/api/airports')
      .set('Authorization', `Bearer ${token}`);

    expect(populated.status).toBe(200);
    expect(populated.body).toEqual(airports);

    mockAirportFindMany.mockResolvedValueOnce([]);
    const empty = await request(app)
      .get('/api/airports')
      .set('Authorization', `Bearer ${token}`);

    expect(empty.status).toBe(200);
    expect(empty.body).toEqual([]);
  });

  it('reports airport database failures without returning demo airports', async () => {
    mockAirportFindMany.mockRejectedValueOnce(new Error('Database unavailable'));

    const res = await request(app)
      .get('/api/airports')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(res.body.error.message).toMatch(/unexpected internal error/i);
  });

  it('GET /api/flights returns flat Flight[] array and X-Total-Count header', async () => {
    mockFlightFindMany.mockResolvedValueOnce([sampleFlightRow]);
    mockFlightCount.mockResolvedValueOnce(1);

    const providerFetch = vi.fn();
    vi.stubGlobal('fetch', providerFetch);
    try {
      const res = await request(app)
        .get('/api/flights?airport=KJFK&status=delayed&minDelay=15')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['x-total-count']).toBe('1');
      expect(res.headers['x-data-origin']).toBe('simulated');
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body[0].id).toBe('FLT-1001');
      expect(res.body[0].origin).toBe('EGLL');
      expect(res.body[0].destination).toBe('KJFK');
      expect(providerFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GET /api/flights/:id resolves flight or returns 404 when missing', async () => {
    mockFlightFindFirst.mockResolvedValueOnce(sampleFlightRow);
    const okRes = await request(app)
      .get('/api/flights/AS-104')
      .set('Authorization', `Bearer ${token}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.flightNumber).toBe('AS-104');

    mockFlightFindFirst.mockResolvedValueOnce(null);
    const missRes = await request(app)
      .get('/api/flights/FLT-9999')
      .set('Authorization', `Bearer ${token}`);
    expect(missRes.status).toBe(404);
    expect(missRes.body.error.code).toBe('FLIGHT_NOT_FOUND');
  });

  it('GET /api/flights/:id/risks returns linked RiskEvent[]', async () => {
    mockFlightFindFirst.mockResolvedValueOnce(sampleFlightRow);
    mockRiskFindMany.mockResolvedValueOnce([
      {
        id: 'RSK-001',
        recordType: 'risk',
        title: 'KJFK Convective Squall Arrival Delay & Gate A04 Overrun',
        category: 'weather',
        airportCode: 'KJFK',
        severity: 'critical',
        impact: 'high',
        probability: 88,
        score: 91,
        detectedSignals: [],
        relatedFlightIds: ['FLT-1001'],
        relatedGateIds: ['GATE-JFK-A04'],
        predictedOccurrence: new Date('2026-11-30T10:55:00Z'),
        description: 'SIMULATED ASSESSMENT',
        consequences: ['Gate conflict'],
        suggestedActions: ['Reassign to Gate A08'],
        status: 'open',
        acknowledgedBy: null,
        acknowledgedAt: null,
        isSimulated: true,
        acknowledgements: [],
      },
    ]);

    const res = await request(app)
      .get('/api/flights/FLT-1001/risks')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe('RSK-001');
  });

  it('OpenSky adapter parses live telemetry and reports provider failure as unavailable', async () => {
    const liveFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        time: 1796036115,
        states: [['abc123', 'AS104   ', 'US', 1796036100, 1796036110, -73.5, 40.6, 10000, false, 240]],
      }),
    });

    const realSnap = await fetchOpenSkyTelemetry(liveFetch as unknown as typeof fetch);
    expect(realSnap.origin).toBe('real');
    expect(realSnap.statesByCallsign.get('AS104')?.speedKts).toBeGreaterThan(400);

    const requestUrl = new URL(String(liveFetch.mock.calls[0]?.[0]));
    expect(requestUrl.pathname).toBe('/api/states/all');
    expect(requestUrl.searchParams.get('lamin')).toBe('6.5');
    expect(requestUrl.searchParams.get('lomin')).toBe('68');
    expect(requestUrl.searchParams.get('lamax')).toBe('37.5');
    expect(requestUrl.searchParams.get('lomax')).toBe('97.5');

    const cachedSnap = await fetchOpenSkyTelemetry(liveFetch as unknown as typeof fetch);
    expect(cachedSnap.origin).toBe('cached');
    expect(liveFetch).toHaveBeenCalledTimes(1);

    clearOpenSkyCache();
    const emptyFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ time: 1796036115, states: null }),
    });
    const emptySnap = await fetchOpenSkyTelemetry(emptyFetch as unknown as typeof fetch);
    expect(emptySnap.origin).toBe('real');
    expect(emptySnap.statesByCallsign.size).toBe(0);

    clearOpenSkyCache();
    const failingFetch = vi.fn().mockRejectedValueOnce(new Error('Network timeout'));
    const unavailableSnap = await fetchOpenSkyTelemetry(failingFetch as unknown as typeof fetch);
    expect(unavailableSnap.origin).toBe('unavailable');
    expect(unavailableSnap.fetchedAt).toBeNull();
    expect(unavailableSnap.statesByCallsign.size).toBe(0);
  });

  it('retains the last successful fetch timestamp when an expired cache refresh fails', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-06T08:00:00.000Z'));
      const liveFetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({ time: 1796036115, states: null }),
      });
      const liveSnapshot = await fetchOpenSkyTelemetry(liveFetch as unknown as typeof fetch);
      expect(liveSnapshot.origin).toBe('real');
      expect(liveSnapshot.fetchedAt).toBe('2026-12-06T08:00:00.000Z');

      const cachedSnapshot = await fetchOpenSkyTelemetry(liveFetch as unknown as typeof fetch);
      expect(cachedSnapshot.origin).toBe('cached');
      expect(cachedSnapshot.fetchedAt).toBe(liveSnapshot.fetchedAt);

      await vi.advanceTimersByTimeAsync(120_001);
      const failedRefresh = await fetchOpenSkyTelemetry(
        vi.fn().mockRejectedValueOnce(new Error('Provider unavailable')) as unknown as typeof fetch
      );
      expect(failedRefresh.origin).toBe('unavailable');
      expect(failedRefresh.fetchedAt).toBe(liveSnapshot.fetchedAt);
      expect(failedRefresh.telemetryRecords).toEqual([]);
    } finally {
      vi.useRealTimers();
      clearOpenSkyCache();
    }
  });

  it('GET /api/flights/live returns separate OpenSky telemetry records', async () => {
    const providerFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        time: 1796036115,
        states: [['abc123', 'AS104   ', 'IN', 1796036100, 1796036110, 72.8, 19.1, 10000, false, 240]],
      }),
    });
    vi.stubGlobal('fetch', providerFetch);

    try {
      const res = await request(app)
        .get('/api/flights/live')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['x-data-origin']).toBe('live');
      expect(res.headers['x-data-source']).toBe('OpenSky Network');
      expect(res.body.status).toBe('live');
      expect(res.body.source).toBe('OpenSky Network');
      expect(res.body.records).toEqual([
        {
          callsign: 'AS104',
          icao24: 'abc123',
          latitude: 19.1,
          longitude: 72.8,
          altitudeFt: 32808,
          speedKts: 467,
          onGround: false,
          positionTimeUnix: 1796036100,
          lastContactUnix: 1796036110,
        },
      ]);
      expect(mockFlightFindMany).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GET /api/flights/live marks a successful empty provider response as empty', async () => {
    const providerFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ time: 1796036115, states: null }),
    });
    vi.stubGlobal('fetch', providerFetch);

    try {
      const res = await request(app)
        .get('/api/flights/live')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['x-data-origin']).toBe('empty');
      expect(res.body.status).toBe('empty');
      expect(res.body.fetchedAt).toBeTruthy();
      expect(res.body.records).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GET /api/flights/live preserves cached status and the original retrieval time for an empty response', async () => {
    const providerFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ time: 1796036115, states: null }),
    });
    vi.stubGlobal('fetch', providerFetch);

    try {
      const first = await request(app)
        .get('/api/flights/live')
        .set('Authorization', `Bearer ${token}`);
      const second = await request(app)
        .get('/api/flights/live')
        .set('Authorization', `Bearer ${token}`);

      expect(first.body.status).toBe('empty');
      expect(second.headers['x-data-origin']).toBe('cached');
      expect(second.body.status).toBe('cached');
      expect(second.body.records).toEqual([]);
      expect(second.body.fetchedAt).toBe(first.body.fetchedAt);
      expect(second.headers['x-data-fetched-at']).toBe(first.headers['x-data-fetched-at']);
      expect(providerFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GET /api/flights/live reports provider failures as unavailable without demo data', async () => {
    const providerFetch = vi.fn().mockRejectedValueOnce(new Error('Provider unavailable'));
    vi.stubGlobal('fetch', providerFetch);

    try {
      const res = await request(app)
        .get('/api/flights/live')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['x-data-origin']).toBe('unavailable');
      expect(res.headers['x-data-source']).toBe('OpenSky Network');
      expect(res.body.status).toBe('unavailable');
      expect(res.body.source).toBe('OpenSky Network');
      expect(res.body.fetchedAt).toBeNull();
      expect(res.headers['x-data-fetched-at']).toBeUndefined();
      expect(res.body.records).toEqual([]);
      expect(res.body.message).toMatch(/temporarily unavailable/i);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
