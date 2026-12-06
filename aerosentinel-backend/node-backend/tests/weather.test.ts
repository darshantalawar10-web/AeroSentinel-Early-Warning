import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';
import { clearWeatherCache, fetchOpenMeteoForecast } from '../src/services/external/openMeteo.adapter.js';

const mockWeatherFindMany = vi.fn();
const mockWeatherFindFirst = vi.fn();
const mockAirportFindUnique = vi.fn();
const mockAirportFindMany = vi.fn();
const mockRiskFindMany = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    weatherObservation: {
      findMany: mockWeatherFindMany,
      findFirst: mockWeatherFindFirst,
    },
    airport: {
      findUnique: mockAirportFindUnique,
      findMany: mockAirportFindMany,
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

const sampleWeatherRow = {
  id: 'WX-JFK-01',
  type: 'alert',
  airportCode: 'KJFK',
  location: 'KJFK Terminal Radar Sector NE',
  lat: 40.6413,
  lng: -73.7781,
  cellRadiusKm: 48,
  conditions: 'Convective Thunderstorm & Gust Front',
  temperature: 14,
  windSpeedKts: 28,
  windGustKts: 44,
  windDirectionDeg: 230,
  windCardinal: 'SW',
  visibilityKm: 3.2,
  precipitationMmHr: 24.5,
  ceilingFt: 1400,
  advisoryLevel: 'severe',
  startTime: new Date('2026-11-30T09:30:00Z'),
  endTime: new Date('2026-11-30T14:30:00Z'),
  affectedFlightIds: ['FLT-1001'],
  linkedRiskIds: ['RSK-001'],
  summary: 'Fast-moving squall line approaching Runway 04L/22R.',
  dataOrigin: 'simulated',
  fetchedAt: new Date('2026-11-30T10:00:00Z'),
};

describe('Stage 5 Weather Monitoring & Open-Meteo Adapter', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-op',
    email: 'operator@aerosentinel.ops',
    name: 'M. Kowalski',
    role: 'operator',
    desk: 'Dispatch',
  });

  beforeEach(() => {
    mockWeatherFindMany.mockReset();
    mockWeatherFindFirst.mockReset();
    mockAirportFindUnique.mockReset();
    mockAirportFindMany.mockReset();
    mockRiskFindMany.mockReset();
    clearWeatherCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('GET /api/weather and /api/weather/current return WeatherObservation[] with origin tag', async () => {
    mockWeatherFindMany.mockResolvedValue([sampleWeatherRow]);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app)
      .get('/api/weather/current?airport=KJFK')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers['x-data-origin']).toBe('simulated');
    expect(res.body[0].id).toBe('WX-JFK-01');
    expect(res.body[0].coords).toEqual([40.6413, -73.7781]);
    expect(res.body[0].origin).toBe('simulated');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GET /api/weather/forecast rejects unknown ICAO airport with 400', async () => {
    mockAirportFindUnique.mockResolvedValueOnce(null);

    const res = await request(app)
      .get('/api/weather/forecast?airport=XXXX&hours=12')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_AIRPORT');
  });

  it('GET /api/weather/current?live=true uses Open-Meteo data for configured airport coordinates', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T08:44:00.000Z'));
    mockAirportFindMany.mockResolvedValueOnce([
      {
        code: 'KJFK',
        name: 'John F. Kennedy International Airport',
        city: 'New York',
        lat: 40.6413,
        lng: -73.7781,
      },
    ]);
    mockWeatherFindMany.mockResolvedValueOnce([]);
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        hourly: {
          time: ['2026-12-05T05:00'],
          temperature_2m: [18.5],
          precipitation: [0],
          wind_speed_10m: [12],
          wind_gusts_10m: [18],
          wind_direction_10m: [90],
          visibility: [12000],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app)
      .get('/api/weather/current?airport=KJFK&live=true')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers['x-data-origin']).toBe('real');
    expect(res.headers['x-data-provenance']).toBe('open-meteo');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('latitude=40.6413&longitude=-73.7781');
    expect(res.body[0]).toMatchObject({
      airport: 'KJFK',
      type: 'forecast',
      temperature: 18.5,
      origin: 'real',
      provenance: 'open-meteo',
      observedAt: '2026-12-05T05:00Z',
      fetchedAt: '2026-12-06T08:44:00.000Z',
      affectedFlightIds: [],
      linkedRiskIds: [],
    });
    expect(res.body[0].wind).toMatchObject({ directionDeg: 90, cardinal: 'E' });
  });

  it('live weather provider failure reports unavailable instead of substituting stored data', async () => {
    mockAirportFindMany.mockResolvedValueOnce([
      {
        code: 'KJFK',
        name: 'John F. Kennedy International Airport',
        city: 'New York',
        lat: 40.6413,
        lng: -73.7781,
      },
    ]);
    mockWeatherFindMany.mockResolvedValueOnce([sampleWeatherRow]);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('provider unavailable')));

    const res = await request(app)
      .get('/api/weather/current?airport=KJFK&live=true')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(503);
    expect(res.headers['x-data-origin']).toBe('unavailable');
    expect(res.headers['x-data-source']).toBe('Open-Meteo');
    expect(res.headers['x-data-fetched-at']).toBeTruthy();
    expect(res.body.error.code).toBe('OPEN_METEO_UNAVAILABLE');
    expect(res.body.error.message).toMatch(/did not return live or cached/i);
  });

  it('Open-Meteo adapter caches real responses and falls back honestly to simulated on error', async () => {
    const fetchOk = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        hourly: {
          time: ['2026-11-30T10:00', '2026-11-30T11:00'],
          temperature_2m: [13.5, 14.2],
          precipitation: [18.0, 2.0],
          wind_speed_10m: [25, 18],
          wind_gusts_10m: [41, 27],
          wind_direction_10m: [230, 270],
          visibility: [2800, 7500],
        },
      }),
    });

    const realRes = await fetchOpenMeteoForecast(
      { airportCode: 'KJFK', lat: 40.6413, lng: -73.7781, hours: 2 },
      fetchOk as unknown as typeof fetch
    );
    expect(realRes.origin).toBe('real');
    expect(realRes.provenance).toBe('open-meteo');
    expect(realRes.hourly).toHaveLength(2);
    expect(realRes.hourly[0].advisoryLevel).toBe('severe');

    const cachedRes = await fetchOpenMeteoForecast(
      { airportCode: 'KJFK', lat: 40.6413, lng: -73.7781, hours: 2 },
      fetchOk as unknown as typeof fetch
    );
    expect(cachedRes.origin).toBe('cached');
    expect(cachedRes.provenance).toBe('open-meteo-cache');
    expect(fetchOk).toHaveBeenCalledTimes(1);

    clearWeatherCache();
    const fetchFail = vi.fn().mockRejectedValueOnce(new Error('Open-Meteo down'));
    const fallbackRes = await fetchOpenMeteoForecast(
      {
        airportCode: 'KJFK',
        lat: 40.6413,
        lng: -73.7781,
        hours: 3,
        fallbackCurrent: {
          temperature: 14,
          windSpeedKts: 28,
          windGustKts: 44,
          precipitationMmHr: 24.5,
          visibilityKm: 3.2,
          conditions: 'Convective Thunderstorm',
          advisoryLevel: 'severe',
        },
      },
      fetchFail as unknown as typeof fetch
    );
    expect(fallbackRes.origin).toBe('simulated');
    expect(fallbackRes.provenance).toBe('stored-observation');
    expect(fallbackRes.hourly).toHaveLength(3);
  });

  it('times out to the stored baseline and rejects unusable provider metrics', async () => {
    vi.useFakeTimers();
    const fetchTimeout = vi.fn(
      (_url: string, options?: RequestInit) =>
        new Promise<never>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );
    const pending = fetchOpenMeteoForecast(
      {
        airportCode: 'KJFK',
        lat: 40.6413,
        lng: -73.7781,
        hours: 1,
        fallbackCurrent: {
          temperature: 14,
          windSpeedKts: 28,
          precipitationMmHr: 24.5,
          visibilityKm: 3.2,
          conditions: 'Stored storm observation',
          advisoryLevel: 'severe',
          observedAt: '2026-11-30T10:00:00Z',
          origin: 'simulated',
        },
      },
      fetchTimeout as unknown as typeof fetch
    );
    await vi.advanceTimersByTimeAsync(2500);
    const timeoutResult = await pending;
    expect(timeoutResult.provenance).toBe('stored-observation');
    expect(timeoutResult.hourly[0].time).toBe('2026-11-30T10:00:00.000Z');

    vi.useRealTimers();
    clearWeatherCache();
    const unusable = await fetchOpenMeteoForecast(
      { airportCode: 'KJFK', lat: 40.6413, lng: -73.7781, hours: 1 },
      vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          hourly: {
            time: ['2026-11-30T10:00'],
            temperature_2m: [Number.NaN],
          },
        }),
      }) as unknown as typeof fetch
    );
    expect(unusable.origin).toBe('simulated');
    expect(unusable.provenance).toBe('simulated-fallback');
  });

  it('GET /api/weather/risks returns weather RiskEvent[] with linked weather summaries', async () => {
    mockRiskFindMany.mockResolvedValueOnce([
      {
        id: 'RSK-001',
        recordType: 'risk',
        title: 'KJFK Squall Risk',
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
        description: 'SIMULATED',
        consequences: [],
        suggestedActions: [],
        status: 'open',
        acknowledgedBy: null,
        acknowledgedAt: null,
        isSimulated: true,
        acknowledgements: [],
      },
    ]);
    mockWeatherFindMany.mockResolvedValueOnce([sampleWeatherRow]);

    const res = await request(app)
      .get('/api/weather/risks?airport=KJFK')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].linkedWeather).toHaveLength(1);
    expect(res.body[0].linkedWeather[0].id).toBe('WX-JFK-01');
  });
});
