import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';

const mockEventFindMany = vi.fn();
const mockCorrelationFindMany = vi.fn();
const mockFlightFindMany = vi.fn();
const mockGateFindMany = vi.fn();
const mockRiskFindMany = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    operationalEvent: { findMany: mockEventFindMany },
    eventCorrelation: { findMany: mockCorrelationFindMany },
    flight: { findMany: mockFlightFindMany },
    gate: { findMany: mockGateFindMany },
    riskAlert: { findMany: mockRiskFindMany },
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

describe('Stage 6 Events, Correlation Graph & Dashboard Analytics', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-admin',
    email: 'admin@aerosentinel.ops',
    name: 'D. Vance',
    role: 'administrator',
    desk: 'Global Dispatch Center',
  });

  beforeEach(() => {
    mockEventFindMany.mockReset();
    mockCorrelationFindMany.mockReset();
    mockFlightFindMany.mockReset();
    mockGateFindMany.mockReset();
    mockRiskFindMany.mockReset();
  });

  it('GET /api/events/correlations and /api/correlation return CorrelationDataset', async () => {
    mockEventFindMany.mockResolvedValue([
      {
        id: 'N-WX-JFK',
        nodeType: 'weather',
        label: 'KJFK Convective Squall',
        subtitle: 'WX-JFK-01 · Gusts 44 kts',
        airportCode: 'KJFK',
        severity: 'critical',
        linkedEntityId: 'WX-JFK-01',
        posX: 40,
        posY: 140,
        metrics: { Rwy: '04L/22R' },
        occurredAt: new Date('2026-11-30T09:30:00Z'),
      },
      {
        id: 'N-FLT-1001',
        nodeType: 'flight',
        label: 'Flight AS-104 (Inbound)',
        subtitle: 'EGLL -> KJFK',
        airportCode: 'KJFK',
        severity: 'high',
        linkedEntityId: 'FLT-1001',
        posX: 340,
        posY: 40,
        metrics: { Gate: 'A04' },
        occurredAt: new Date('2026-11-30T09:50:00Z'),
      },
    ]);
    mockCorrelationFindMany.mockResolvedValue([
      {
        id: 'E-01',
        sourceEventId: 'N-WX-JFK',
        targetEventId: 'N-FLT-1001',
        relationType: 'delays',
        strength: 0.92,
        label: 'Holding +40m',
        windowMinutes: 240,
      },
    ]);

    const res1 = await request(app)
      .get('/api/events/correlations?airport=KJFK&windowMinutes=240')
      .set('Authorization', `Bearer ${token}`);
    expect(res1.status).toBe(200);
    expect(res1.body.nodes).toHaveLength(2);
    expect(res1.body.edges[0].source).toBe('N-WX-JFK');
    expect(res1.body.edges[0].target).toBe('N-FLT-1001');

    const res2 = await request(app)
      .get('/api/correlation?airport=KJFK')
      .set('Authorization', `Bearer ${token}`);
    expect(res2.status).toBe(200);
    expect(res2.body.nodes).toHaveLength(2);
  });

  it('GET /api/dashboard/overview and /api/analytics return live DB-computed KPIs and series', async () => {
    const sampleFlights = [
      {
        scheduledDeparture: new Date('2026-11-30T10:00:00Z'),
        scheduledArrival: new Date('2026-11-30T12:00:00Z'),
        status: 'delayed',
        delayMinutes: 40,
      },
      {
        scheduledDeparture: new Date('2026-11-30T14:00:00Z'),
        scheduledArrival: new Date('2026-11-30T16:00:00Z'),
        status: 'enroute',
        delayMinutes: 0,
      },
    ];
    const sampleGates = [
      { airportCode: 'KJFK', terminal: 'Terminal 4', hasConflict: true },
      { airportCode: 'KJFK', terminal: 'Terminal 4', hasConflict: false },
    ];
    const sampleRisks = [
      {
        id: 'RSK-001',
        recordType: 'risk',
        title: 'KJFK Squall',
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
        isSimulated: true,
        acknowledgements: [],
      },
    ];

    mockFlightFindMany.mockResolvedValue(sampleFlights);
    mockGateFindMany.mockResolvedValue(sampleGates);
    mockRiskFindMany.mockResolvedValue(sampleRisks);

    const overviewRes = await request(app)
      .get('/api/dashboard/overview?airport=KJFK&window=24h')
      .set('Authorization', `Bearer ${token}`);

    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.kpis).toEqual({
      monitoredFlights: 2,
      delayedFlights: 1,
      openAlerts: 1,
      predictedDisruptions: 1,
      gateConflicts: 1,
    });
    expect(overviewRes.body.simulated).toBe(true);

    const analyticsRes = await request(app)
      .get('/api/analytics')
      .set('Authorization', `Bearer ${token}`);

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.flightActivitySeries).toHaveLength(8);
    expect(analyticsRes.body.riskTrendSeries).toHaveLength(7);
    expect(analyticsRes.body.gateConflictHistogram[0]).toEqual({
      terminal: 'KJFK T4',
      conflicts: 1,
      resolved: 1,
    });
  });
});
