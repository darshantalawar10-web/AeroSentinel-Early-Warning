import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockUserFindUnique = vi.fn();
const mockAirportFindMany = vi.fn();
const mockFlightFindMany = vi.fn();
const mockFlightCount = vi.fn();
const mockFlightFindUnique = vi.fn();
const mockGateFindMany = vi.fn();
const mockRiskFindMany = vi.fn();
const mockWeatherFindMany = vi.fn();
const mockEventFindMany = vi.fn();
const mockCorrelationFindMany = vi.fn();
const mockPredictionCreate = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    airport: { findMany: mockAirportFindMany },
    flight: { findMany: mockFlightFindMany, count: mockFlightCount, findUnique: mockFlightFindUnique },
    gate: { findMany: mockGateFindMany },
    riskAlert: { findMany: mockRiskFindMany },
    weatherObservation: { findMany: mockWeatherFindMany },
    operationalEvent: { findMany: mockEventFindMany },
    eventCorrelation: { findMany: mockCorrelationFindMany },
    predictionRecord: { create: mockPredictionCreate },
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

describe('Stage 11 End-to-End Frontend-Backend API Contract Flow', () => {
  const app = createApp();

  beforeEach(() => {
    mockUserFindUnique.mockReset();
    mockAirportFindMany.mockReset();
    mockFlightFindMany.mockReset();
    mockFlightCount.mockReset();
    mockFlightCount.mockResolvedValue(1);
    mockFlightFindUnique.mockReset();
    mockGateFindMany.mockReset();
    mockRiskFindMany.mockReset();
    mockWeatherFindMany.mockReset();
    mockEventFindMany.mockReset();
    mockCorrelationFindMany.mockReset();
    mockPredictionCreate.mockReset();
  });

  it('completes full operator login -> store hydration -> AI fallback -> logout flow', async () => {
    const passwordHash = await bcrypt.hash('AeroOps2026!', 4);
    mockUserFindUnique.mockResolvedValueOnce({
      id: 'usr-ops-1',
      email: 'operator@aerosentinel.ops',
      name: 'M. Kowalski (Oceanic Dispatch)',
      passwordHash,
      role: 'operator',
      desk: 'North Atlantic Sector',
      avatarUrl: null,
    });

    // 1. Login (matches OperatorLoginModal -> apiProvider.login)
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'operator@aerosentinel.ops',
      password: 'AeroOps2026!',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();
    expect(loginRes.body.user.role).toBe('operator');

    const token = loginRes.body.token as string;

    mockUserFindUnique.mockResolvedValueOnce({
      id: 'usr-ops-1',
      email: 'operator@aerosentinel.ops',
      name: 'M. Kowalski (Oceanic Dispatch)',
      passwordHash,
      role: 'operator',
      desk: 'North Atlantic Sector',
      avatarUrl: null,
    });

    // 2. Verify session (/api/auth/me)
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('operator@aerosentinel.ops');

    // 3. Hydrate all AeroStore endpoints in parallel (matches useAeroStore.refreshAll + EventCorrelationPage)
    mockAirportFindMany.mockResolvedValueOnce([
      {
        code: 'KJFK',
        iata: 'JFK',
        name: 'John F. Kennedy International',
        city: 'New York',
        country: 'USA',
        lat: 40.6413,
        lng: -73.7781,
        timezone: 'America/New_York',
        activeRunways: ['04L/22R'],
      },
    ]);

    mockFlightFindMany.mockResolvedValue([
      {
        id: 'FLT-1001',
        flightNumber: 'AS-104',
        airline: 'AeroSentinel Air',
        originCode: 'EGLL',
        destinationCode: 'KJFK',
        scheduledDeparture: new Date('2026-11-30T06:00:00Z'),
        scheduledArrival: new Date('2026-11-30T10:15:00Z'),
        estimatedDeparture: new Date('2026-11-30T06:00:00Z'),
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
        altitudeFt: 11200,
        speedKts: 315,
        passengers: 286,
        dataOrigin: 'simulated',
      },
    ]);

    mockGateFindMany.mockResolvedValue([
      {
        id: 'GATE-JFK-A04',
        code: 'A04',
        airportCode: 'KJFK',
        terminal: 'Terminal A',
        status: 'conflict',
        assignedFlightId: 'FLT-1001',
        capacity: 'Widebody',
        hasConflict: true,
        conflictReason: 'Overlap 28 min',
        history: [],
        assignments: [],
      },
    ]);

    mockRiskFindMany.mockResolvedValue([
      {
        id: 'RSK-001',
        alertCode: 'NOTIF-01',
        recordType: 'risk',
        title: 'KJFK Squall Delay',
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
        description: 'SIMULATED: Storm cell arrival delay.',
        consequences: ['Gate overrun'],
        suggestedActions: ['Advisory reassignment to A08'],
        status: 'open',
        acknowledgedBy: null,
        acknowledgedAt: null,
        isSimulated: true,
        createdAt: new Date('2026-11-30T09:35:00Z'),
        updatedAt: new Date('2026-11-30T09:35:00Z'),
        acknowledgements: [],
      },
    ]);

    mockWeatherFindMany.mockResolvedValueOnce([
      {
        id: 'WX-JFK-01',
        type: 'METAR',
        airportCode: 'KJFK',
        location: 'KJFK Tower',
        lat: 40.6413,
        lng: -73.7781,
        cellRadiusKm: 42,
        conditions: 'Convective Thunderstorm',
        temperature: 14,
        windSpeedKts: 28,
        windGustKts: 44,
        windDirectionDeg: 240,
        windCardinal: 'WSW',
        visibilityKm: 3.2,
        precipitationMmHr: 18.4,
        ceilingFt: 1100,
        advisoryLevel: 'severe',
        startTime: new Date('2026-11-30T09:30:00Z'),
        endTime: new Date('2026-11-30T14:00:00Z'),
        affectedFlightIds: ['FLT-1001'],
        linkedRiskIds: ['RSK-001'],
        summary: 'SIMULATED: Squall line crossing approach.',
        dataOrigin: 'simulated',
        fetchedAt: new Date('2026-11-30T10:00:00Z'),
      },
    ]);

    mockEventFindMany.mockResolvedValueOnce([
      {
        id: 'N-WX-JFK',
        nodeType: 'weather',
        label: 'KJFK Squall',
        subtitle: '44 kt gusts',
        airportCode: 'KJFK',
        severity: 'critical',
        linkedEntityId: 'WX-JFK-01',
        posX: 40,
        posY: 80,
        metrics: {},
        occurredAt: new Date('2026-11-30T09:30:00Z'),
      },
    ]);

    mockCorrelationFindMany.mockResolvedValueOnce([]);

    const [airportsRes, flightsRes, gatesRes, risksRes, weatherRes, alertsRes, analyticsRes, corrRes] =
      await Promise.all([
        request(app).get('/api/airports').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/flights').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/gates').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/risks').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/weather').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/alerts').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/analytics').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/events/correlations').set('Authorization', `Bearer ${token}`),
      ]);

    expect(airportsRes.status).toBe(200);
    expect(flightsRes.status).toBe(200);
    expect(gatesRes.status).toBe(200);
    expect(risksRes.status).toBe(200);
    expect(weatherRes.status).toBe(200);
    expect(alertsRes.status).toBe(200);
    expect(analyticsRes.status).toBe(200);
    expect(corrRes.status).toBe(200);

    expect(airportsRes.body[0].code).toBe('KJFK');
    expect(flightsRes.body[0].flightNumber).toBe('AS-104');
    expect(gatesRes.body[0].hasConflict).toBe(true);
    expect(risksRes.body[0].isSimulated).toBe(true);
    expect(weatherRes.body[0].origin).toBe('simulated');
    expect(alertsRes.body[0].id).toBe('NOTIF-01');
    expect(Array.isArray(analyticsRes.body.flightActivitySeries)).toBe(true);
    expect(corrRes.body.nodes).toHaveLength(1);

    // 4. Verify AI fallback works safely even if FastAPI is offline
    mockFlightFindUnique.mockResolvedValueOnce({ id: 'FLT-1001' });
    mockPredictionCreate.mockResolvedValueOnce({ id: 'PRD-1' });
    const aiRes = await request(app)
      .post('/api/ai/predict-delay')
      .set('Authorization', `Bearer ${token}`)
      .send({
        flightId: 'FLT-1001',
        airport: 'KJFK',
        weatherSeverity: 'severe',
        windSpeedKts: 40,
        visibilityKm: 3.0,
        scheduledDepartureHour: 10,
        gateOverlapMinutes: 28,
      });

    expect(aiRes.status).toBe(200);
    expect(aiRes.body.modelMetadata.syntheticTraining).toBe(false);
    expect(aiRes.body.modelMetadata.trainingProvenance).toBe('not-applicable');

    // 5. Logout
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);
  });
});
