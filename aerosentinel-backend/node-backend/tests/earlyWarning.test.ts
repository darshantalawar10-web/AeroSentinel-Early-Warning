import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';

const mockFlightFindMany = vi.fn();
const mockFlightFindUnique = vi.fn();
const mockFlightCount = vi.fn();
const mockAirportFindMany = vi.fn();
const mockRiskAlertFindUnique = vi.fn();
const mockRiskAlertCreate = vi.fn();
const mockRiskAlertUpdate = vi.fn();
const mockRiskAlertFindMany = vi.fn();
const mockPredictionCreate = vi.fn();
const mockOpEventFindMany = vi.fn();
const mockEventCorrFindMany = vi.fn();
const mockGateFindMany = vi.fn();
const mockDisruptionImpactFindMany = vi.fn();
const mockEmitToAirportRooms = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    flight: {
      findMany: mockFlightFindMany,
      findUnique: mockFlightFindUnique,
      count: mockFlightCount,
    },
    airport: { findMany: mockAirportFindMany },
    riskAlert: {
      findUnique: mockRiskAlertFindUnique,
      create: mockRiskAlertCreate,
      update: mockRiskAlertUpdate,
      findMany: mockRiskAlertFindMany,
    },
    predictionRecord: { create: mockPredictionCreate },
    operationalEvent: { findMany: mockOpEventFindMany },
    eventCorrelation: { findMany: mockEventCorrFindMany },
    gate: { findMany: mockGateFindMany },
    disruptionImpact: { findMany: mockDisruptionImpactFindMany },
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

vi.mock('../src/sockets/socket.server.js', () => ({
  emitToAirportRooms: mockEmitToAirportRooms,
}));

const { createApp } = await import('../src/app.js');
const {
  DemoScenarioController,
} = await import('../src/modules/earlyWarning/earlyWarning.scenarios.js');
const {
  runEarlyWarningCycle,
  startEarlyWarningScheduler,
  stopEarlyWarningScheduler,
  getEarlyWarningStatusService,
} = await import('../src/modules/earlyWarning/earlyWarning.service.js');

describe('Proactive Early-Warning System (Demo & Live Shared Pipeline)', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-ops-ew',
    email: 'operator@aerosentinel.ops',
    name: 'M. Kowalski',
    role: 'operator',
    desk: 'Network Ops',
  });

  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFlightFindMany.mockResolvedValue([]);
    mockFlightFindUnique.mockResolvedValue(null);
    mockFlightCount.mockResolvedValue(20);
    mockPredictionCreate.mockResolvedValue({ id: 'pred-ew-1' });
    mockOpEventFindMany.mockResolvedValue([]);
    mockEventCorrFindMany.mockResolvedValue([]);
    mockRiskAlertFindMany.mockResolvedValue([]);
    mockGateFindMany.mockResolvedValue([]);
    mockDisruptionImpactFindMany.mockResolvedValue([]);
  });

  afterEach(() => {
    stopEarlyWarningScheduler();
    globalThis.fetch = originalFetch;
  });

  it('generates deterministic synthetic scenarios and supports start/pause/resume/reset/replay and accelerated clock', () => {
    const controller = new DemoScenarioController();
    const s1 = controller.selectScenario('developing_fog');
    expect(s1.scenarioId).toBe('developing_fog');
    expect(s1.currentStageIndex).toBe(0);

    const run1 = controller.getSyntheticUpcomingFlights();
    const run2 = controller.getSyntheticUpcomingFlights();
    expect(run1).toEqual(run2);
    expect(run1.flights.length).toBe(5);
    expect(run1.flights[0].inputProvenance).toBe('simulated');

    const started = controller.start({ speedMultiplier: 4 });
    expect(started.status).toBe('running');
    expect(started.speedMultiplier).toBe(4);

    const paused = controller.pause();
    expect(paused.status).toBe('paused');

    const resumed = controller.resume();
    expect(resumed.status).toBe('running');

    expect(controller.advanceStage()).toBe(true);
    const stage2 = controller.getState();
    expect(stage2.currentStageIndex).toBe(1);
    expect(Date.parse(stage2.simulatedClockIso)).toBeGreaterThan(
      Date.parse(started.simulatedClockIso)
    );

    const replayed = controller.replay();
    expect(replayed.status).toBe('running');
    expect(replayed.currentStageIndex).toBe(0);

    const reset = controller.reset();
    expect(reset.status).toBe('idle');
    expect(reset.evaluationsCount).toBe(0);
  });

  it('runs shared ML pipeline for Demo Scenario, prevents duplicate alerts, propagates disruption, and preserves provenance', async () => {
    let callCount = 0;
    const mlFetch = vi.fn(async (input: RequestInfo | URL) => {
      callCount += 1;
      const url = String(input);
      if (url.endsWith('/predict-delay')) {
        return {
          ok: true,
          json: async () => ({
            flightId: 'DEMO-IGO642',
            predictedDelayMinutes: 32,
            delayClass: 'delayed',
            probability: 0.78,
            featuresUsed: { airport: 'VOBL' },
            modelMetadata: {
              name: 'delay-rf-v1',
              version: '2.1.0-indian-aviation-live19',
              syntheticTraining: false,
              trainingProvenance: 'historical',
              source: 'ml',
              disclaimer: 'Historical dataset model.',
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          predictedSeverity: 'high',
          probability: 0.81,
          compositeScore: 76,
          anomalyFlag: true,
          anomalyScore: -0.05,
          featuresUsed: { airport: 'VOBL' },
          modelMetadata: {
            name: 'risk-rf-v1',
            version: '2.1.0-indian-aviation-live19',
            syntheticTraining: false,
            trainingProvenance: 'historical',
            source: 'ml',
            disclaimer: 'Historical dataset model.',
          },
        }),
      } as Response;
    }) as unknown as typeof fetch;

    mockOpEventFindMany.mockResolvedValue([
      {
        id: 'N-WX-BLR',
        nodeType: 'weather',
        label: 'VOBL Fog',
        subtitle: 'Low visibility',
        airportCode: 'VOBL',
        severity: 'high',
        linkedEntityId: 'WX-BLR-01',
        posX: 10,
        posY: 10,
        metrics: {},
      },
      {
        id: 'N-FLT-IGO642',
        nodeType: 'flight',
        label: 'IGO642',
        subtitle: 'Delay cascade',
        airportCode: 'VOBL',
        severity: 'high',
        linkedEntityId: 'DEMO-IGO642',
        posX: 20,
        posY: 20,
        metrics: {},
      },
    ]);
    mockEventCorrFindMany.mockResolvedValue([
      {
        id: 'E-1',
        sourceEventId: 'N-WX-BLR',
        targetEventId: 'N-FLT-IGO642',
        relationType: 'delays',
        strength: 0.9,
        label: 'delays',
      },
    ]);

    // First cycle: no existing alert -> creates RiskAlert (isSimulated: true)
    mockRiskAlertFindUnique.mockResolvedValue(null);
    mockRiskAlertCreate.mockImplementation(async ({ data }) => ({
      ...data,
      createdAt: new Date(),
      acknowledgedBy: null,
      acknowledgedAt: null,
    }));

    const first = await runEarlyWarningCycle('demo', {
      airport: 'VOBL',
      deps: { fetchImpl: mlFetch },
    });

    expect(callCount).toBeGreaterThanOrEqual(2);
    expect(first.dataStatus).toBe('ok');
    expect(first.evaluations.length).toBeGreaterThanOrEqual(1);
    const ev1 = first.evaluations[0];
    expect(ev1.inputProvenance).toBe('simulated');
    expect(ev1.modelTrainingProvenance).toBe('historical');
    expect(ev1.predictionSource).toBe('ml');
    expect(ev1.syntheticTraining).toBe(false);
    expect(ev1.qualifiesForWarning).toBe(true);
    expect(ev1.alertAction).toBe('created');
    expect(ev1.downstreamImpact?.affectedFlightIds).toContain('DEMO-IGO642');
    expect(mockRiskAlertCreate.mock.calls[0][0].data.isSimulated).toBe(true);
    expect(mockPredictionCreate.mock.calls[0][0].data.featuresUsed.inputProvenance).toBe('simulated');
    expect(mockEmitToAirportRooms).toHaveBeenCalledWith(
      'VOBL',
      'risk:new-alert',
      expect.any(Object)
    );
    expect(mockEmitToAirportRooms).toHaveBeenCalledWith(
      'VOBL',
      'disruption:propagated',
      expect.any(Object)
    );

    // Second cycle with identical score & severity -> duplicate prevented ('unchanged')
    mockRiskAlertCreate.mockClear();
    mockRiskAlertFindUnique.mockResolvedValue({
      id: 'EW-DEMO-DEMO-IGO642',
      alertCode: 'EW-DEMO-DEMO-IGO642',
      severity: 'critical',
      score: 76,
    });

    const second = await runEarlyWarningCycle('demo', {
      airport: 'VOBL',
      deps: { fetchImpl: mlFetch },
    });
    expect(second.evaluations[0].alertAction).toBe('unchanged');
    expect(mockRiskAlertCreate).not.toHaveBeenCalled();
    expect(mockRiskAlertUpdate).not.toHaveBeenCalled();
  });

  it('runs Live Data mode using verified schedules + Open-Meteo + OpenSky and reports insufficient_data when none exist', async () => {
    mockFlightFindMany.mockResolvedValueOnce([]);
    const emptyLive = await runEarlyWarningCycle('live');
    expect(emptyLive.dataStatus).toBe('insufficient_data');
    expect(emptyLive.evaluations).toHaveLength(0);

    const upcomingDep = new Date(Date.now() + 45 * 60 * 1000);
    const upcomingArr = new Date(upcomingDep.getTime() + 120 * 60 * 1000);
    mockFlightFindMany.mockResolvedValueOnce([
      {
        id: 'FLT-LIVE-1',
        flightNumber: 'IGO642',
        airline: 'Indigo',
        originCode: 'VOBL',
        destinationCode: 'VIDP',
        scheduledDeparture: upcomingDep,
        scheduledArrival: upcomingArr,
        status: 'scheduled',
        route: [
          [13.1986, 77.7066],
          [28.5562, 77.1],
        ],
        dataOrigin: 'real',
      },
    ]);
    mockAirportFindMany.mockResolvedValueOnce([
      { code: 'VOBL', lat: 13.1986, lng: 77.7066 },
      { code: 'VIDP', lat: 28.5562, lng: 77.1 },
    ]);

    const externalFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('open-meteo')) {
        return {
          ok: true,
          json: async () => ({
            hourly: {
              time: [upcomingDep.toISOString()],
              temperature_2m: [22.5],
              precipitation: [18.0],
              wind_speed_10m: [24],
              wind_gusts_10m: [40],
              wind_direction_10m: [250],
              visibility: [1200],
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          time: Math.floor(Date.now() / 1000),
          states: [['800abc', 'IGO642 ', 'India', null, null, 77.7, 13.2, 0, true, 0]],
        }),
      } as Response;
    }) as unknown as typeof fetch;

    // Simulate ML service unreachable -> deterministic rule fallback preserves live input provenance
    const failingMlFetch = vi
      .fn()
      .mockRejectedValue(new Error('ECONNREFUSED 127.0.0.1:8001')) as unknown as typeof fetch;
    mockRiskAlertFindUnique.mockResolvedValue(null);
    mockRiskAlertCreate.mockImplementation(async ({ data }) => ({
      ...data,
      createdAt: new Date(),
      acknowledgedBy: null,
      acknowledgedAt: null,
    }));

    const liveResult = await runEarlyWarningCycle('live', {
      externalFetchImpl: externalFetch,
      deps: { fetchImpl: failingMlFetch },
    });

    expect(liveResult.dataStatus).toBe('ok');
    expect(liveResult.evaluations).toHaveLength(1);
    const liveEval = liveResult.evaluations[0];
    expect(liveEval.inputProvenance).toBe('live');
    expect(liveEval.predictionSource).toBe('rule-fallback');
    expect(liveEval.modelTrainingProvenance).toBe('not-applicable');
    expect(liveEval.qualifiesForWarning).toBe(true);
    expect(mockRiskAlertCreate.mock.calls[0][0].data.isSimulated).toBe(false);
  });

  it('exposes authenticated /api/early-warning/status and /simulation/control and supports scheduler shutdown', async () => {
    startEarlyWarningScheduler({ intervalSec: 60, predictionWindowMin: 180 });
    expect(getEarlyWarningStatusService().scheduler.liveActive).toBe(true);

    const statusRes = await request(app)
      .get('/api/early-warning/status')
      .set('Authorization', `Bearer ${token}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.simulation.scenarios).toHaveLength(5);

    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Offline')) as unknown as typeof fetch;
    const ctrlRes = await request(app)
      .post('/api/early-warning/simulation/control')
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'select', scenarioId: 'normal_operations' });
    expect(ctrlRes.status).toBe(200);
    expect(ctrlRes.body.simulation.scenarioId).toBe('normal_operations');

    stopEarlyWarningScheduler();
    expect(getEarlyWarningStatusService().scheduler.liveActive).toBe(false);
  });

  it('supports full operational response lifecycle, gate feasibility, baseline-vs-intervention comparison, and response metrics', async () => {
    const {
      clearDemoResponseRecords,
      computeOperationalResponseMetrics,
      ensureWarningResponseRecord,
      transitionWarningResponseService,
    } = await import('../src/modules/earlyWarning/earlyWarning.response.js');

    clearDemoResponseRecords();
    const emptyMetrics = computeOperationalResponseMetrics('demo');
    expect(emptyMetrics.totalWarnings).toBe(0);
    expect(emptyMetrics.averageTimeToAcknowledgeSeconds).toBeNull();
    expect(emptyMetrics.averageTimeToFirstReviewSeconds).toBeNull();

    const evalSeed = {
      flightId: 'DEMO-IGO642',
      flightNumber: 'IGO642',
      airline: 'Indigo',
      origin: 'VOBL',
      destination: 'VIDP',
      scheduledDeparture: new Date(Date.now() + 90 * 60 * 1000).toISOString(),
      mode: 'demo' as const,
      predictedDelayMinutes: 30,
      delayClass: 'delayed' as const,
      delayProbability: 0.77,
      predictedRiskSeverity: 'high' as const,
      riskProbability: 0.8,
      compositeScore: 78,
      anomalyFlag: true,
      anomalyScore: -0.04,
      qualifiesForWarning: true,
      warningSeverity: 'critical' as const,
      contributingSignals: [
        'Reduced visibility (0.8 km) at VOBL',
        'Gate turnaround overlap (20 min)',
      ],
      recommendations: [],
      inputProvenance: 'simulated' as const,
      modelTrainingProvenance: 'historical' as const,
      predictionSource: 'ml' as const,
      syntheticTraining: false,
      modelName: 'delay-rf-v1',
      modelVersion: '2.1.0-indian-aviation-live19',
      predictedAt: new Date(Date.now() - 5000).toISOString(),
      alertId: 'EW-DEMO-DEMO-IGO642',
      alertCode: 'EW-DEMO-DEMO-IGO642',
      alertAction: 'created' as const,
      downstreamImpact: null,
    };

    const record = await ensureWarningResponseRecord({
      evaluation: evalSeed,
      scenarioId: 'developing_fog',
    });

    expect(record.state).toBe('new_warning');
    expect(record.recommendations.some((r) => r.category === 'gate_conflict')).toBe(true);
    expect(record.recommendations.some((r) => r.category === 'potential_flight_delay')).toBe(true);
    expect(record.recommendations.some((r) => r.category === 'combined_weather_operational')).toBe(
      true
    );

    // Reject unauthenticated access to /api/early-warning/response
    const unauthRes = await request(app)
      .post('/api/early-warning/response')
      .send({ alertKey: record.alertKey, action: 'acknowledge' });
    expect(unauthRes.status).toBe(401);

    // Reject invalid same-gate reassignment
    const gateRec = record.recommendations.find((r) => r.category === 'gate_conflict')!;
    const sameGateRes = await request(app)
      .post('/api/early-warning/response')
      .set('Authorization', `Bearer ${token}`)
      .send({
        alertKey: record.alertKey,
        action: 'propose_mitigation',
        recommendationId: gateRec.id,
        targetGateId: gateRec.sourceGateId,
      });
    expect(sameGateRes.status).toBe(400);

    // Acknowledge -> Review -> Propose Gate Reassignment -> Accept & Compare Baseline vs Intervention
    const ackRes = await request(app)
      .post('/api/early-warning/response')
      .set('Authorization', `Bearer ${token}`)
      .send({ alertKey: record.alertKey, action: 'acknowledge' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.record.state).toBe('acknowledged');
    expect(ackRes.body.record.acknowledgedBy).toBe('M. Kowalski');

    const revRes = await request(app)
      .post('/api/early-warning/response')
      .set('Authorization', `Bearer ${token}`)
      .send({ alertKey: record.alertKey, action: 'review' });
    expect(revRes.status).toBe(200);
    expect(revRes.body.record.state).toBe('under_review');

    const propRes = await request(app)
      .post('/api/early-warning/response')
      .set('Authorization', `Bearer ${token}`)
      .send({
        alertKey: record.alertKey,
        action: 'propose_mitigation',
        recommendationId: gateRec.id,
      });
    expect(propRes.status).toBe(200);
    expect(propRes.body.record.state).toBe('mitigation_proposed');
    const proposalId = propRes.body.record.proposals[0].id as string;

    const acceptRes = await request(app)
      .post('/api/early-warning/response')
      .set('Authorization', `Bearer ${token}`)
      .send({
        alertKey: record.alertKey,
        action: 'accept_proposal',
        proposalId,
      });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.record.state).toBe('proposal_accepted');
    const cmp = acceptRes.body.record.comparison;
    expect(cmp.isSimulatedCounterfactual).toBe(true);
    expect(cmp.baseline.gateConflictsCount).toBe(1);
    expect(cmp.intervention.gateConflictsCount).toBe(0);
    expect(cmp.deltas.gateConflictsDelta).toBe(-1);
    expect(cmp.outcome).toBe('improved');

    // Non-gate operational advisory does NOT fabricate gate-conflict improvement
    const delayRec = record.recommendations.find((r) => r.category === 'potential_flight_delay')!;
    const prop2 = await transitionWarningResponseService({
      alertKey: record.alertKey,
      action: 'propose_mitigation',
      operatorName: 'M. Kowalski',
      recommendationId: delayRec.id,
    });
    const accepted2 = await transitionWarningResponseService({
      alertKey: record.alertKey,
      action: 'accept_proposal',
      operatorName: 'M. Kowalski',
      proposalId: prop2.proposals[1].id,
    });
    expect(accepted2.comparison?.deltas.gateConflictsDelta).toBe(0);
    expect(accepted2.comparison?.outcome).toBe('unchanged');

    // Monitor -> Resolve
    await transitionWarningResponseService({
      alertKey: record.alertKey,
      action: 'monitor',
      operatorName: 'M. Kowalski',
    });
    const resolved = await transitionWarningResponseService({
      alertKey: record.alertKey,
      action: 'resolve',
      operatorName: 'M. Kowalski',
    });
    expect(resolved.state).toBe('resolved');

    const metrics = computeOperationalResponseMetrics('demo');
    expect(metrics.isSimulatedMetrics).toBe(true);
    expect(metrics.totalWarnings).toBe(1);
    expect(metrics.acknowledgedCount).toBe(1);
    expect(metrics.acceptedProposalsCount).toBe(2);
    expect(metrics.resolvedCount).toBe(1);
    expect(metrics.averageTimeToAcknowledgeSeconds).not.toBeNull();
    expect(metrics.averageAlertLeadTimeMinutes).not.toBeNull();

    // Live metrics remain strictly separated from Demo metrics (unaffected by Demo actions)
    const liveMetrics = computeOperationalResponseMetrics('live');
    expect(liveMetrics.isSimulatedMetrics).toBe(false);
    expect(liveMetrics.acknowledgedCount).toBe(0);
    expect(liveMetrics.acceptedProposalsCount).toBe(0);
  });
});
