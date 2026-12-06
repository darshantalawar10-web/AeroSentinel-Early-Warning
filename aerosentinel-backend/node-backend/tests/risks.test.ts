import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';
import { computeExplainableRiskScore } from '../src/modules/risks/riskScoring.engine.js';
import { clearWeatherCache } from '../src/services/external/openMeteo.adapter.js';

const mockRiskFindMany = vi.fn();
const mockRiskFindFirst = vi.fn();
const mockRiskCount = vi.fn();
const mockAirportFindUnique = vi.fn();
const mockWeatherFindFirst = vi.fn();
const mockGateFindMany = vi.fn();
const mockFlightFindMany = vi.fn();
const mockTransaction = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    riskAlert: {
      findMany: mockRiskFindMany,
      findFirst: mockRiskFindFirst,
      count: mockRiskCount,
    },
    airport: { findUnique: mockAirportFindUnique },
    weatherObservation: { findFirst: mockWeatherFindFirst },
    gate: { findMany: mockGateFindMany },
    flight: { findMany: mockFlightFindMany },
    $transaction: mockTransaction,
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

const sampleRiskRow = {
  id: 'RSK-001',
  alertCode: 'NOTIF-01',
  recordType: 'risk',
  title: 'KJFK Convective Squall Arrival Delay & Gate A04 Overrun',
  category: 'weather',
  airportCode: 'KJFK',
  severity: 'critical',
  impact: 'high',
  probability: 88,
  score: 91,
  detectedSignals: [
    { type: 'SIGMET Cell', source: 'NOAA / NEXRAD Sim', timestamp: '2026-11-30T09:32:00Z', value: '44 kt gusts' },
  ],
  relatedFlightIds: ['FLT-1001', 'FLT-1006'],
  relatedGateIds: ['GATE-JFK-A04', 'GATE-JFK-A08'],
  predictedOccurrence: new Date('2026-11-30T10:55:00Z'),
  description: 'SIMULATED ASSESSMENT: Thunderstorm squall forcing holding.',
  consequences: ['Gate A04 occupancy conflict'],
  suggestedActions: ['Reassign AS-208 to Gate A08'],
  status: 'open',
  acknowledgedBy: null,
  acknowledgedAt: null,
  isSimulated: true,
  createdAt: new Date('2026-11-30T09:35:00Z'),
  updatedAt: new Date('2026-11-30T09:35:00Z'),
  acknowledgements: [
    {
      id: 'AUD-101',
      riskAlertId: 'RSK-001',
      actorName: 'Correlation Rule Engine (Simulated)',
      action: 'detected',
      note: 'Composite threshold exceeded.',
      createdAt: new Date('2026-11-30T09:35:00Z'),
    },
  ],
};

describe('Stage 6 Explainable Risk Scoring & Risk Intelligence', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-admin',
    email: 'admin@aerosentinel.ops',
    name: 'D. Vance (Duty Ops Lead)',
    role: 'administrator',
    desk: 'Global Dispatch Center',
  });

  beforeEach(() => {
    mockRiskFindMany.mockReset();
    mockRiskFindFirst.mockReset();
    mockRiskCount.mockReset();
    mockAirportFindUnique.mockReset();
    mockWeatherFindFirst.mockReset();
    mockGateFindMany.mockReset();
    mockFlightFindMany.mockReset();
    mockTransaction.mockReset();
    clearWeatherCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('computeExplainableRiskScore produces deterministic critical vs low scores with factor breakdowns', () => {
    const critical = computeExplainableRiskScore({
      weatherAdvisoryLevel: 'severe',
      windGustKts: 44,
      visibilityKm: 3.2,
      gateConflictCount: 2,
      gateOverlapMinutes: 28,
      delayedFlightsCount: 6,
      totalAirportFlights: 10,
      maxFlightDelayMinutes: 45,
      crewOrTechnicalSignals: 2,
    });

    expect(critical.score).toBeGreaterThanOrEqual(80);
    expect(critical.severity).toBe('critical');
    expect(critical.impact).toBe('high');
    expect(critical.isSimulated).toBe(true);
    expect(critical.factors).toHaveLength(4);
    expect(critical.factors.reduce((sum, f) => sum + f.weight, 0)).toBeCloseTo(1.0);

    const low = computeExplainableRiskScore({
      weatherAdvisoryLevel: 'normal',
      windGustKts: 10,
      visibilityKm: 10,
      gateConflictCount: 0,
      gateOverlapMinutes: 0,
      delayedFlightsCount: 0,
      totalAirportFlights: 10,
      maxFlightDelayMinutes: 0,
      crewOrTechnicalSignals: 0,
    });
    expect(low.score).toBeLessThan(30);
    expect(low.severity).toBe('low');
  });

  it('GET /api/risks and GET /api/risks/:id return RiskEvent DTOs with auditTrail', async () => {
    mockRiskFindMany.mockResolvedValueOnce([sampleRiskRow]);

    const listRes = await request(app)
      .get('/api/risks?airport=KJFK&severity=critical&minProbability=70')
      .set('Authorization', `Bearer ${token}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].id).toBe('RSK-001');
    expect(listRes.body[0].auditTrail).toHaveLength(1);

    mockRiskFindFirst.mockResolvedValueOnce(null);
    const missRes = await request(app)
      .get('/api/risks/RSK-999')
      .set('Authorization', `Bearer ${token}`);
    expect(missRes.status).toBe(404);
  });

  it('POST /api/risks/:id/acknowledge persists audit log and marks resolved when requested', async () => {
    mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        riskAlert: {
          findFirst: vi.fn().mockResolvedValueOnce(sampleRiskRow),
          update: vi.fn().mockResolvedValueOnce({
            ...sampleRiskRow,
            status: 'resolved',
            acknowledgedBy: 'D. Vance (Duty Ops Lead)',
            acknowledgedAt: new Date('2026-11-30T10:15:00Z'),
            acknowledgements: [
              ...sampleRiskRow.acknowledgements,
              {
                id: 'AUD-102',
                actorName: 'D. Vance (Duty Ops Lead)',
                action: 'resolved',
                note: 'Mitigated via Gate A08 reassignment.',
                createdAt: new Date('2026-11-30T10:15:00Z'),
              },
            ],
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/risks/RSK-001/acknowledge')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: 'RSK-001',
        note: 'Mitigated via Gate A08 reassignment.',
        resolve: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('resolved');
    expect(res.body.auditTrail).toHaveLength(2);
    expect(res.body.auditTrail[1].action).toBe('resolved');
  });

  it('POST /api/risks/evaluate computes explainable hub score from DB telemetry', async () => {
    mockAirportFindUnique.mockResolvedValueOnce({ code: 'KJFK', lat: 40.6413, lng: -73.7781 });
    mockWeatherFindFirst.mockResolvedValueOnce({
      advisoryLevel: 'severe',
      temperature: 14,
      windGustKts: 44,
      windSpeedKts: 28,
      visibilityKm: 3.2,
      precipitationMmHr: 24.5,
      dataOrigin: 'simulated',
      fetchedAt: new Date('2026-11-30T10:00:00Z'),
    });
    mockGateFindMany.mockResolvedValueOnce([
      {
        id: 'GATE-JFK-A04',
        hasConflict: true,
        assignments: [
          {
            id: '1',
            flightId: 'FLT-1001',
            flightNumber: 'AS-104',
            estimatedStart: new Date('2026-11-30T10:55:00Z'),
            estimatedEnd: new Date('2026-11-30T12:25:00Z'),
          },
          {
            id: '2',
            flightId: 'FLT-1006',
            flightNumber: 'AS-208',
            estimatedStart: new Date('2026-11-30T11:57:00Z'),
            estimatedEnd: new Date('2026-11-30T13:45:00Z'),
          },
        ],
      },
    ]);
    mockFlightFindMany.mockResolvedValueOnce([
      { status: 'delayed', delayMinutes: 40 },
      { status: 'enroute', delayMinutes: 0 },
    ]);
    mockRiskCount.mockResolvedValueOnce(2);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app)
      .post('/api/risks/evaluate')
      .set('Authorization', `Bearer ${token}`)
      .send({ airport: 'KJFK' });

    expect(res.status).toBe(200);
    expect(res.body.airport).toBe('KJFK');
    expect(res.body.score).toBeGreaterThanOrEqual(70);
    expect(res.body.severity).toBe('high');
    expect(res.body.factors).toHaveLength(4);
    expect(res.body.weather.provenance).toBe('stored-observation');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses Open-Meteo metrics and provider timestamp when live weather risk is explicitly enabled', async () => {
    mockAirportFindUnique.mockResolvedValueOnce({
      code: 'KJFK',
      lat: 40.6413,
      lng: -73.7781,
    });
    mockWeatherFindFirst.mockResolvedValueOnce({
      advisoryLevel: 'normal',
      temperature: 16,
      windGustKts: 10,
      windSpeedKts: 8,
      visibilityKm: 10,
      precipitationMmHr: 0,
      conditions: 'Stored baseline',
      dataOrigin: 'simulated',
      fetchedAt: new Date('2026-11-30T10:00:00Z'),
    });
    mockGateFindMany.mockResolvedValueOnce([]);
    mockFlightFindMany.mockResolvedValueOnce([]);
    mockRiskCount.mockResolvedValueOnce(0);
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        hourly: {
          time: ['2026-12-05T05:00'],
          temperature_2m: [21],
          precipitation: [0],
          wind_speed_10m: [20],
          wind_gusts_10m: [34],
          wind_direction_10m: [180],
          visibility: [4000],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app)
      .post('/api/risks/evaluate')
      .set('Authorization', `Bearer ${token}`)
      .send({ airport: 'KJFK', useLiveWeather: true });

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('latitude=40.6413&longitude=-73.7781');
    expect(res.headers['x-data-origin']).toBe('real');
    expect(res.headers['x-data-provenance']).toBe('open-meteo');
    expect(res.body.weather).toMatchObject({
      coordinates: [40.6413, -73.7781],
      observedAt: '2026-12-05T05:00Z',
      origin: 'real',
      provenance: 'open-meteo',
      advisoryLevel: 'advisory',
      temperatureC: 21,
      windSpeedKts: 20,
      windGustKts: 34,
      visibilityKm: 4,
    });
    expect(res.body.factors[0].rawMetric).toContain('advisory');
  });
});
