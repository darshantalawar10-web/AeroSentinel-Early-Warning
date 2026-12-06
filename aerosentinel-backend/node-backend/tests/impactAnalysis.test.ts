import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';
import { traverseDisruptionCascade } from '../src/modules/impactAnalysis/propagation.engine.js';

const mockEventFindMany = vi.fn();
const mockEventFindFirst = vi.fn();
const mockCorrelationFindMany = vi.fn();
const mockRiskFindMany = vi.fn();
const mockFlightFindMany = vi.fn();
const mockGateFindMany = vi.fn();
const mockImpactFindMany = vi.fn();
const mockImpactUpsert = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    operationalEvent: {
      findMany: mockEventFindMany,
      findFirst: mockEventFindFirst,
    },
    eventCorrelation: { findMany: mockCorrelationFindMany },
    riskAlert: { findMany: mockRiskFindMany },
    flight: { findMany: mockFlightFindMany },
    gate: { findMany: mockGateFindMany },
    disruptionImpact: {
      findMany: mockImpactFindMany,
      upsert: mockImpactUpsert,
    },
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

const nodesFixture = [
  {
    id: 'N-WX-JFK',
    nodeType: 'weather',
    label: 'KJFK Convective Squall',
    subtitle: 'WX-JFK-01',
    airportCode: 'KJFK',
    severity: 'critical' as const,
    linkedEntityId: 'WX-JFK-01',
    posX: 40,
    posY: 140,
    metrics: { Gusts: '44 kts' },
  },
  {
    id: 'N-FLT-1001',
    nodeType: 'flight',
    label: 'Flight AS-104',
    subtitle: 'EGLL -> KJFK',
    airportCode: 'KJFK',
    severity: 'high' as const,
    linkedEntityId: 'FLT-1001',
    posX: 340,
    posY: 40,
    metrics: {},
  },
  {
    id: 'N-GATE-A04',
    nodeType: 'gate',
    label: 'Gate A04 Conflict',
    subtitle: '28 min overlap',
    airportCode: 'KJFK',
    severity: 'critical' as const,
    linkedEntityId: 'GATE-JFK-A04',
    posX: 660,
    posY: 60,
    metrics: {},
  },
  {
    id: 'N-FLT-1006',
    nodeType: 'flight',
    label: 'Flight AS-208',
    subtitle: 'KJFK -> EGLL',
    airportCode: 'KJFK',
    severity: 'high' as const,
    linkedEntityId: 'FLT-1006',
    posX: 970,
    posY: 40,
    metrics: {},
  },
  {
    id: 'N-DISP-JFK',
    nodeType: 'disruption',
    label: 'Transatlantic Bank Disruption',
    subtitle: 'RSK-001',
    airportCode: 'KJFK',
    severity: 'critical' as const,
    linkedEntityId: 'RSK-001',
    posX: 1270,
    posY: 115,
    metrics: {},
  },
];

const edgesFixture = [
  { id: 'E-01', sourceEventId: 'N-WX-JFK', targetEventId: 'N-FLT-1001', relationType: 'delays', strength: 0.92, label: 'Holding +40m' },
  { id: 'E-04', sourceEventId: 'N-FLT-1001', targetEventId: 'N-GATE-A04', relationType: 'conflicts_with', strength: 0.95, label: '28m Overrun' },
  { id: 'E-05', sourceEventId: 'N-GATE-A04', targetEventId: 'N-FLT-1006', relationType: 'delays', strength: 0.89, label: 'Boarding Hold' },
  { id: 'E-07', sourceEventId: 'N-FLT-1006', targetEventId: 'N-DISP-JFK', relationType: 'cascades_to', strength: 0.88, label: 'Downstream Slot' },
  // Cyclic edge back to root to verify cycle guard
  { id: 'E-CYCLE', sourceEventId: 'N-DISP-JFK', targetEventId: 'N-WX-JFK', relationType: 'cascades_to', strength: 0.1, label: 'Loop guard test' },
];

const flightsFixture = [
  {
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
    route: [],
    altitudeFt: 36000,
    speedKts: 485,
    passengers: 312,
    dataOrigin: 'simulated',
  },
  {
    id: 'FLT-1006',
    flightNumber: 'AS-208',
    airline: 'AeroSentinel Air',
    originCode: 'KJFK',
    destinationCode: 'EGLL',
    scheduledDeparture: new Date('2026-11-30T13:15:00Z'),
    scheduledArrival: new Date('2026-11-30T20:20:00Z'),
    estimatedDeparture: new Date('2026-11-30T13:45:00Z'),
    estimatedArrival: new Date('2026-11-30T20:50:00Z'),
    status: 'delayed',
    delayMinutes: 30,
    aircraftType: 'B777-300ER',
    gateAssigned: 'A04',
    tailNumber: 'N774AS',
    route: [],
    altitudeFt: 0,
    speedKts: 0,
    passengers: 318,
    dataOrigin: 'simulated',
  },
];

const gatesFixture = [
  {
    id: 'GATE-JFK-A04',
    code: 'A04',
    airportCode: 'KJFK',
    terminal: 'Terminal 4',
    status: 'conflict',
    assignedFlightId: 'FLT-1001',
    capacity: 'Widebody',
    hasConflict: true,
    conflictReason: '28m overrun',
    history: [],
    assignments: [],
  },
];

const risksFixture = [
  {
    id: 'RSK-001',
    relatedFlightIds: ['FLT-1001', 'FLT-1006'],
    relatedGateIds: ['GATE-JFK-A04'],
    suggestedActions: ['Reassign AS-208 to Gate A08'],
  },
];

describe('Stage 7 Disruption Propagation & Impact Analysis', () => {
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
    mockEventFindFirst.mockReset();
    mockCorrelationFindMany.mockReset();
    mockRiskFindMany.mockReset();
    mockFlightFindMany.mockReset();
    mockGateFindMany.mockReset();
    mockImpactFindMany.mockReset();
    mockImpactUpsert.mockReset();
  });

  it('traverseDisruptionCascade traverses multi-hop BFS DAG without infinite cycles', () => {
    const result = traverseDisruptionCascade({
      triggerId: 'N-WX-JFK',
      nodes: nodesFixture,
      edges: edgesFixture,
      risks: risksFixture,
      flights: flightsFixture,
    });

    expect(result.impactedNodeIds).toHaveLength(5);
    expect(result.depthByNode).toEqual({
      'N-WX-JFK': 0,
      'N-FLT-1001': 1,
      'N-GATE-A04': 2,
      'N-FLT-1006': 3,
      'N-DISP-JFK': 4,
    });
    expect(result.affectedFlightIds).toEqual(['FLT-1001', 'FLT-1006']);
    expect(result.affectedGateIds).toEqual(['GATE-JFK-A04']);
    expect(result.totalDelayMinutes).toBe(70);
    expect(result.impactSeverity).toBe('critical');
    expect(result.mitigationOptions).toContain('Reassign AS-208 to Gate A08');
  });

  it('GET /api/impact-analysis lists available triggers with cascade estimates', async () => {
    mockEventFindMany.mockResolvedValueOnce(nodesFixture);
    mockCorrelationFindMany.mockResolvedValueOnce(edgesFixture);
    mockRiskFindMany.mockResolvedValueOnce(risksFixture);
    mockFlightFindMany.mockResolvedValueOnce(flightsFixture);
    mockGateFindMany.mockResolvedValueOnce(gatesFixture);
    mockImpactFindMany.mockResolvedValueOnce([]);

    const res = await request(app)
      .get('/api/impact-analysis?airport=KJFK')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.simulated).toBe(true);
    expect(res.body.predicted).toBe(true);
    expect(res.body.triggers.length).toBe(3);
    expect(res.body.triggers[0].triggerId).toBe('N-WX-JFK');
    expect(res.body.triggers[0].estimatedDelayMinutes).toBe(70);
  });

  it('GET /api/impact-analysis/:id resolves trigger cascade, persists snapshot, and handles 404', async () => {
    mockEventFindFirst.mockResolvedValueOnce(nodesFixture[0]);
    mockEventFindMany.mockResolvedValueOnce(nodesFixture);
    mockCorrelationFindMany.mockResolvedValueOnce(edgesFixture);
    mockRiskFindMany.mockResolvedValueOnce(risksFixture);
    mockFlightFindMany.mockResolvedValueOnce(flightsFixture);
    mockGateFindMany.mockResolvedValueOnce(gatesFixture);
    mockImpactUpsert.mockResolvedValueOnce({ id: 'IMP-N-WX-JFK' });

    const res = await request(app)
      .get('/api/impact-analysis/WX-JFK-01')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.triggerId).toBe('N-WX-JFK');
    expect(res.body.impactedNodes).toHaveLength(5);
    expect(res.body.affectedFlights).toHaveLength(2);
    expect(res.body.affectedGates).toHaveLength(1);
    expect(res.body.totalDelayMinutes).toBe(70);
    expect(res.body.predicted).toBe(true);
    expect(res.body.simulated).toBe(true);
    expect(mockImpactUpsert).toHaveBeenCalledTimes(1);

    mockEventFindFirst.mockResolvedValueOnce(null);
    const missRes = await request(app)
      .get('/api/impact-analysis/N-UNKNOWN')
      .set('Authorization', `Bearer ${token}`);
    expect(missRes.status).toBe(404);
    expect(missRes.body.error.code).toBe('TRIGGER_NOT_FOUND');
  });
});
