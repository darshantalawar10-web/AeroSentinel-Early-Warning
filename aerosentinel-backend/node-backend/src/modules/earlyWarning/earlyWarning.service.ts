import type { ImpactLevel, Prisma, RiskSeverity } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { emitToAirportRooms } from '../../sockets/socket.server.js';
import { toAlertNotificationDto } from '../../utils/dtoMappers.js';
import { logger } from '../../utils/logger.js';
import {
  predictDelayService,
  predictRiskService,
  type AiServiceDeps,
} from '../ai/ai.service.js';
import { loadCorrelationContext } from '../impactAnalysis/impactAnalysis.repository.js';
import { traverseDisruptionCascade } from '../impactAnalysis/propagation.engine.js';
import { getLiveUpcomingFlights } from './earlyWarning.liveProvider.js';
import {
  clearDemoResponseRecords,
  computeOperationalResponseMetrics,
  ensureWarningResponseRecord,
  listWarningResponseRecords,
} from './earlyWarning.response.js';
import { DemoScenarioController } from './earlyWarning.scenarios.js';
import type {
  DownstreamImpactSummary,
  EarlyWarningCandidateFlight,
  EarlyWarningCycleSummary,
  EarlyWarningEvaluationResult,
  OperationalMode,
  ScenarioPresetId,
  SimulationStateDto,
} from './earlyWarning.types.js';

const HUMAN_IN_THE_LOOP_RECOMMENDATIONS = [
  'Review potentially delayed flight schedule and turnaround buffer',
  'Monitor changing weather and visibility conditions at origin hub',
  'Inspect possible gate conflicts and spare stand availability',
  'Evaluate modeled downstream network effects before peak bank',
  'Consider an advisory gate reassignment if turnaround overlap persists',
  'Escalate for authorized operator review (advisory only)',
];

const demoController = new DemoScenarioController();

const latestCycles: Record<OperationalMode, EarlyWarningCycleSummary | null> = {
  demo: null,
  live: null,
};

const cycleInProgress: Record<OperationalMode, boolean> = {
  demo: false,
  live: false,
};

let demoTimer: ReturnType<typeof setTimeout> | null = null;
let liveTimer: ReturnType<typeof setInterval> | null = null;
let liveIntervalSec = 60;
let liveWindowMin = 180;

function computeWeatherScore(candidate: EarlyWarningCandidateFlight): number {
  const sevBase: Record<EarlyWarningCandidateFlight['weather']['weatherSeverity'], number> = {
    normal: 15,
    advisory: 45,
    warning: 72,
    severe: 90,
  };
  let score = sevBase[candidate.weather.weatherSeverity];
  if (candidate.weather.visibilityMeters <= 1000) score = Math.max(score, 85);
  else if (candidate.weather.visibilityMeters <= 2500) score = Math.max(score, 68);
  if (candidate.weather.windSpeedKmh >= 50) score = Math.max(score, 82);
  if (candidate.weather.precipMm >= 20) score = Math.max(score, 84);
  return Math.min(100, Math.max(5, Math.round(score)));
}

function deriveWarningSeverity(params: {
  predictedDelayMinutes: number;
  riskSeverity: RiskSeverity;
  anomalyFlag: boolean;
}): { qualifies: boolean; severity: RiskSeverity } {
  const { predictedDelayMinutes, riskSeverity, anomalyFlag } = params;
  const qualifies =
    predictedDelayMinutes >= 15 || riskSeverity !== 'low' || anomalyFlag;

  if (!qualifies) {
    return { qualifies: false, severity: 'low' };
  }

  if (
    predictedDelayMinutes >= 45 ||
    riskSeverity === 'critical' ||
    (riskSeverity === 'high' && anomalyFlag)
  ) {
    return { qualifies: true, severity: 'critical' };
  }

  if (predictedDelayMinutes >= 25 || riskSeverity === 'high' || anomalyFlag) {
    return { qualifies: true, severity: 'high' };
  }

  return { qualifies: true, severity: 'medium' };
}

function toImpactLevel(severity: RiskSeverity): ImpactLevel {
  if (severity === 'critical' || severity === 'high') return 'high';
  if (severity === 'medium') return 'medium';
  return 'low';
}

function buildContributingSignals(
  candidate: EarlyWarningCandidateFlight,
  predictedDelayMinutes: number,
  riskSeverity: RiskSeverity,
  anomalyFlag: boolean
): string[] {
  const signals: string[] = [];
  const visKm = Number((candidate.weather.visibilityMeters / 1000).toFixed(2));
  if (visKm < 5) {
    signals.push(`Reduced visibility (${visKm} km) at ${candidate.origin}`);
  }
  if (candidate.weather.windSpeedKmh >= 30) {
    signals.push(`Elevated surface wind (${candidate.weather.windSpeedKmh} km/h)`);
  }
  if (candidate.weather.precipMm > 0) {
    signals.push(`Precipitation (${candidate.weather.precipMm} mm/hr)`);
  }
  if (candidate.gateOverlapMinutes > 0) {
    signals.push(`Gate turnaround overlap (${candidate.gateOverlapMinutes} min)`);
  }
  if (candidate.holdingFlights > 0) {
    signals.push(`Inbound holding traffic (${candidate.holdingFlights} aircraft)`);
  }
  signals.push(`ML delay estimate: ${predictedDelayMinutes} min`);
  signals.push(`ML risk class: ${riskSeverity}`);
  if (anomalyFlag) {
    signals.push('IsolationForest operational anomaly flagged');
  }
  return signals;
}

async function computeDownstreamImpact(
  candidate: EarlyWarningCandidateFlight,
  mode: OperationalMode
): Promise<DownstreamImpactSummary | null> {
  try {
    const context = await loadCorrelationContext(candidate.origin);
    if (!context.nodes.length) return null;

    const trigger =
      context.nodes.find((n) => n.linkedEntityId === candidate.flightId) ??
      context.nodes.find(
        (n) =>
          n.airportCode === candidate.origin &&
          (n.nodeType === 'weather' || n.nodeType === 'risk')
      ) ??
      context.nodes[0];

    if (!trigger) return null;

    const cascade = traverseDisruptionCascade({
      triggerId: trigger.id,
      nodes: context.nodes,
      edges: context.edges,
      risks: context.risks,
      flights: context.flights,
    });

    const summary: DownstreamImpactSummary = {
      triggerId: trigger.id,
      affectedFlightIds: cascade.affectedFlightIds,
      affectedGateIds: cascade.affectedGateIds,
      totalDelayMinutes: cascade.totalDelayMinutes,
      impactSeverity: cascade.impactSeverity,
      simulated: mode === 'demo',
    };

    if (cascade.affectedFlightIds.length > 0 || cascade.affectedGateIds.length > 0) {
      emitToAirportRooms(candidate.origin, 'disruption:propagated', {
        triggerId: trigger.id,
        affectedFlightIds: cascade.affectedFlightIds,
        affectedGateIds: cascade.affectedGateIds,
        totalDelayMinutes: cascade.totalDelayMinutes,
        predicted: true,
        simulated: true,
      });
    }

    return summary;
  } catch {
    return null;
  }
}

async function upsertEarlyWarningAlert(params: {
  candidate: EarlyWarningCandidateFlight;
  mode: OperationalMode;
  warningSeverity: RiskSeverity;
  compositeScore: number;
  riskProbability: number;
  predictedDelayMinutes: number;
  contributingSignals: string[];
  predictionSource: string;
  modelTrainingProvenance: string;
}): Promise<{ alertId: string | null; alertCode: string | null; action: 'created' | 'updated' | 'unchanged' | 'none' }> {
  const {
    candidate,
    mode,
    warningSeverity,
    compositeScore,
    riskProbability,
    predictedDelayMinutes,
    contributingSignals,
    predictionSource,
    modelTrainingProvenance,
  } = params;

  if (
    typeof prisma.riskAlert?.findUnique !== 'function' ||
    typeof prisma.riskAlert?.create !== 'function'
  ) {
    return { alertId: null, alertCode: null, action: 'none' };
  }

  const alertCode = `EW-${mode.toUpperCase()}-${candidate.flightId}`;
  const isSimulated = mode === 'demo';
  const probPct = Math.round(riskProbability * 100);
  const title = `${isSimulated ? '[DEMO] ' : ''}${candidate.flightNumber} (${candidate.origin}→${candidate.destination}) Early Warning`;
  const description = `${
    isSimulated ? 'SIMULATED INPUTS: ' : 'LIVE DATA: '
  }ML predicted ${predictedDelayMinutes}m delay and ${warningSeverity} risk (engine=${predictionSource}, modelProvenance=${modelTrainingProvenance}, inputProvenance=${candidate.inputProvenance}).`;

  const signalsJson = contributingSignals.map((sig, idx) => ({
    type: `early_warning_signal_${idx + 1}`,
    source: `${predictionSource}:${candidate.inputProvenance}`,
    timestamp: new Date().toISOString(),
    value: sig,
  })) as Prisma.InputJsonValue;

  const existing = await prisma.riskAlert
    .findUnique({ where: { alertCode } })
    .catch(() => null);

  if (!existing) {
    const created = await prisma.riskAlert.create({
      data: {
        id: alertCode,
        alertCode,
        recordType: 'risk',
        title,
        category: 'weather',
        airportCode: candidate.origin,
        severity: warningSeverity,
        impact: toImpactLevel(warningSeverity),
        probability: probPct,
        score: compositeScore,
        detectedSignals: signalsJson,
        relatedFlightIds: [candidate.flightId],
        relatedGateIds: [],
        predictedOccurrence: new Date(candidate.scheduledDeparture),
        description,
        consequences: [
          `Estimated departure delay: ${predictedDelayMinutes} min`,
          'Potential turnaround buffer compression at hub',
        ],
        suggestedActions: HUMAN_IN_THE_LOOP_RECOMMENDATIONS,
        status: 'open',
        isSimulated,
        acknowledgements: {
          create: {
            actorName: 'AeroSentinel Early-Warning Evaluator',
            action: 'detected',
            note: `Early warning generated (${warningSeverity}, score ${compositeScore}, input=${candidate.inputProvenance}).`,
          },
        },
      },
    });

    emitToAirportRooms(candidate.origin, 'risk:new-alert', {
      alert: toAlertNotificationDto(created),
    });

    return { alertId: created.id, alertCode: created.alertCode, action: 'created' };
  }

  // Duplicate prevention: only update if severity or score changed materially
  const severityChanged = existing.severity !== warningSeverity;
  const scoreChanged = Math.abs(existing.score - compositeScore) >= 5;
  if (!severityChanged && !scoreChanged) {
    return { alertId: existing.id, alertCode: existing.alertCode, action: 'unchanged' };
  }

  const updated = await prisma.riskAlert.update({
    where: { id: existing.id },
    data: {
      severity: warningSeverity,
      impact: toImpactLevel(warningSeverity),
      probability: probPct,
      score: compositeScore,
      detectedSignals: signalsJson,
      description,
      acknowledgements: {
        create: {
          actorName: 'AeroSentinel Early-Warning Evaluator',
          action: 'detected',
          note: `Early warning updated (${existing.severity}→${warningSeverity}, score ${existing.score}→${compositeScore}).`,
        },
      },
    },
  });

  emitToAirportRooms(candidate.origin, 'risk:updated', {
    risk: {
      id: updated.id,
      score: updated.score,
      probability: updated.probability,
      severity: updated.severity,
      status: updated.status,
      airport: updated.airportCode,
    },
  });

  return { alertId: updated.id, alertCode: updated.alertCode, action: 'updated' };
}

/**
 * Shared prediction, risk evaluation, alert generation, and propagation pipeline
 * used identically by both Demo Scenario and Live Data modes.
 */
export async function evaluateCandidateFlight(
  candidate: EarlyWarningCandidateFlight,
  mode: OperationalMode,
  deps?: AiServiceDeps
): Promise<EarlyWarningEvaluationResult> {
  const depDate = new Date(candidate.scheduledDeparture);
  const arrDate = new Date(candidate.scheduledArrival);
  const durationMin = Math.max(
    15,
    Math.round((arrDate.getTime() - depDate.getTime()) / 60000)
  );
  const jsDay = depDate.getUTCDay();
  const dayOfWeek = (jsDay + 6) % 7;
  const isWeekend = dayOfWeek >= 5 ? 1 : 0;
  const weatherScore = computeWeatherScore(candidate);

  const sharedContext = {
    origin: candidate.origin,
    destination: candidate.destination,
    airline: candidate.airline,
    visibility: candidate.weather.visibilityMeters,
    visibilityUnit: 'm' as const,
    windSpeed: candidate.weather.windSpeedKmh,
    windSpeedUnit: 'kmh' as const,
    pressure: candidate.weather.pressureHpa,
    pressureUnit: 'hpa' as const,
    precipitation: candidate.weather.precipMm,
    precipUnit: 'mm' as const,
    humidityPct: candidate.weather.humidityPct,
    cloudCoverPct: candidate.weather.cloudCoverPct,
    ...(candidate.weather.weatherCode !== undefined
      ? { weatherCode: candidate.weather.weatherCode }
      : {}),
    ...(candidate.weather.weatherDesc !== undefined
      ? { weatherDesc: candidate.weather.weatherDesc }
      : {}),
    distanceKm: candidate.distanceKm,
    month: depDate.getUTCMonth() + 1,
    dayOfWeek,
    isWeekend,
    arrHour: arrDate.getUTCHours(),
    scheduledDurationMin: durationMin,
    originDailyFlights: candidate.originDailyFlights,
    routeFrequency: candidate.routeFrequency,
    ...(candidate.liveDepartureDelayMinutes !== undefined
      ? { liveDepartureDelayMinutes: candidate.liveDepartureDelayMinutes }
      : {}),
  };

  const aiDeps: AiServiceDeps = {
    ...deps,
    enableLiveEnrichment: false,
    inputProvenance: candidate.inputProvenance,
  };

  const [delayRes, riskRes] = await Promise.all([
    predictDelayService(
      {
        flightId: candidate.flightId,
        airport: candidate.origin,
        weatherSeverity: candidate.weather.weatherSeverity,
        windSpeedKts: Number((candidate.weather.windSpeedKmh / 1.852).toFixed(1)),
        visibilityKm: Number((candidate.weather.visibilityMeters / 1000).toFixed(2)),
        scheduledDepartureHour: depDate.getUTCHours(),
        gateOverlapMinutes: candidate.gateOverlapMinutes,
        ...sharedContext,
      },
      aiDeps
    ),
    predictRiskService(
      {
        airport: candidate.origin,
        category: 'weather',
        weatherScore,
        gateOverlapMinutes: candidate.gateOverlapMinutes,
        holdingFlights: candidate.holdingFlights,
        depHour: depDate.getUTCHours(),
        ...sharedContext,
      },
      aiDeps
    ),
  ]);

  const warningCheck = deriveWarningSeverity({
    predictedDelayMinutes: delayRes.predictedDelayMinutes,
    riskSeverity: riskRes.predictedSeverity,
    anomalyFlag: riskRes.anomalyFlag,
  });

  const contributingSignals = buildContributingSignals(
    candidate,
    delayRes.predictedDelayMinutes,
    riskRes.predictedSeverity,
    riskRes.anomalyFlag
  );

  let alertId: string | null = null;
  let alertCode: string | null = null;
  let alertAction: 'created' | 'updated' | 'unchanged' | 'none' = 'none';
  let downstreamImpact: DownstreamImpactSummary | null = null;

  if (warningCheck.qualifies) {
    const alertResult = await upsertEarlyWarningAlert({
      candidate,
      mode,
      warningSeverity: warningCheck.severity,
      compositeScore: riskRes.compositeScore,
      riskProbability: riskRes.probability,
      predictedDelayMinutes: delayRes.predictedDelayMinutes,
      contributingSignals,
      predictionSource: delayRes.modelMetadata.source,
      modelTrainingProvenance: delayRes.modelMetadata.trainingProvenance,
    });
    alertId = alertResult.alertId;
    alertCode = alertResult.alertCode;
    alertAction = alertResult.action;
    downstreamImpact = await computeDownstreamImpact(candidate, mode);
  }

  const evaluationResult: EarlyWarningEvaluationResult = {
    flightId: candidate.flightId,
    flightNumber: candidate.flightNumber,
    airline: candidate.airline,
    origin: candidate.origin,
    destination: candidate.destination,
    scheduledDeparture: candidate.scheduledDeparture,
    mode,
    predictedDelayMinutes: delayRes.predictedDelayMinutes,
    delayClass: delayRes.delayClass,
    delayProbability: delayRes.probability,
    predictedRiskSeverity: riskRes.predictedSeverity,
    riskProbability: riskRes.probability,
    compositeScore: riskRes.compositeScore,
    anomalyFlag: riskRes.anomalyFlag,
    anomalyScore: riskRes.anomalyScore,
    qualifiesForWarning: warningCheck.qualifies,
    warningSeverity: warningCheck.severity,
    contributingSignals,
    recommendations: warningCheck.qualifies ? HUMAN_IN_THE_LOOP_RECOMMENDATIONS : [],
    inputProvenance: candidate.inputProvenance,
    modelTrainingProvenance: delayRes.modelMetadata.trainingProvenance,
    predictionSource: delayRes.modelMetadata.source,
    syntheticTraining: delayRes.modelMetadata.syntheticTraining,
    modelName: delayRes.modelMetadata.name,
    modelVersion: delayRes.modelMetadata.version,
    predictedAt: new Date().toISOString(),
    alertId,
    alertCode,
    alertAction,
    downstreamImpact,
  };

  if (warningCheck.qualifies) {
    await ensureWarningResponseRecord({
      evaluation: evaluationResult,
      scenarioId: mode === 'demo' ? demoController.getState().scenarioId : undefined,
    });
  }

  return evaluationResult;
}

export async function runEarlyWarningCycle(
  mode: OperationalMode,
  opts?: {
    airport?: string;
    deps?: AiServiceDeps;
    externalFetchImpl?: typeof fetch;
    now?: Date;
  }
): Promise<EarlyWarningCycleSummary> {
  if (cycleInProgress[mode]) {
    if (latestCycles[mode]) return latestCycles[mode]!;
  }

  cycleInProgress[mode] = true;
  if (mode === 'demo') demoController.setEvaluating(true);

  try {
    const evaluatedAt = new Date().toISOString();

    if (mode === 'demo') {
      const { simulatedClockIso, flights } = demoController.getSyntheticUpcomingFlights(
        opts?.airport
      );
      const state = demoController.getState();

      if (flights.length === 0) {
        const emptySummary: EarlyWarningCycleSummary = {
          mode: 'demo',
          evaluatedAt,
          dataStatus: 'insufficient_data',
          statusMessage: 'No upcoming synthetic flights remain in the current simulation window.',
          providerSources: {
            schedules: `Synthetic Scenario (${state.scenarioName})`,
            weather: `Synthetic Forecast (${state.stageLabel})`,
            telemetry: 'Synthetic Schedule Provider',
            weatherFetchedAt: simulatedClockIso,
            telemetryFetchedAt: simulatedClockIso,
          },
          eligibleFlightsCount: 0,
          warningsCount: 0,
          evaluations: [],
        };
        latestCycles.demo = emptySummary;
        demoController.recordEvaluation(evaluatedAt);
        return emptySummary;
      }

      const evaluations: EarlyWarningEvaluationResult[] = [];
      for (const flight of flights) {
        evaluations.push(await evaluateCandidateFlight(flight, 'demo', opts?.deps));
      }

      const summary: EarlyWarningCycleSummary = {
        mode: 'demo',
        evaluatedAt,
        dataStatus: 'ok',
        statusMessage: `Evaluated ${evaluations.length} synthetic upcoming flight(s) at ${state.stageLabel}.`,
        providerSources: {
          schedules: `Synthetic Scenario (${state.scenarioName})`,
          weather: `Synthetic Forecast (${state.stageLabel})`,
          telemetry: 'Synthetic Schedule Provider (no live APIs)',
          weatherFetchedAt: simulatedClockIso,
          telemetryFetchedAt: simulatedClockIso,
        },
        eligibleFlightsCount: flights.length,
        warningsCount: evaluations.filter((e) => e.qualifiesForWarning).length,
        evaluations,
      };
      latestCycles.demo = summary;
      demoController.recordEvaluation(evaluatedAt);
      return summary;
    }

    // LIVE DATA MODE
    const batch = await getLiveUpcomingFlights({
      predictionWindowMin: liveWindowMin,
      airport: opts?.airport,
      now: opts?.now,
      externalFetchImpl: opts?.externalFetchImpl,
    });

    if (batch.dataStatus !== 'ok' || batch.flights.length === 0) {
      const summary: EarlyWarningCycleSummary = {
        mode: 'live',
        evaluatedAt,
        dataStatus: batch.dataStatus,
        statusMessage: batch.statusMessage,
        providerSources: batch.providerSources,
        eligibleFlightsCount: 0,
        warningsCount: 0,
        evaluations: [],
      };
      latestCycles.live = summary;
      return summary;
    }

    const evaluations: EarlyWarningEvaluationResult[] = [];
    for (const flight of batch.flights) {
      evaluations.push(await evaluateCandidateFlight(flight, 'live', opts?.deps));
    }

    const summary: EarlyWarningCycleSummary = {
      mode: 'live',
      evaluatedAt,
      dataStatus: 'ok',
      statusMessage: batch.statusMessage,
      providerSources: batch.providerSources,
      eligibleFlightsCount: batch.flights.length,
      warningsCount: evaluations.filter((e) => e.qualifiesForWarning).length,
      evaluations,
    };
    latestCycles.live = summary;
    return summary;
  } finally {
    cycleInProgress[mode] = false;
    if (mode === 'demo') demoController.setEvaluating(false);
  }
}

function clearDemoTimer(): void {
  if (demoTimer) {
    clearTimeout(demoTimer);
    demoTimer = null;
  }
}

function scheduleNextDemoTick(): void {
  clearDemoTimer();
  const state = demoController.getState();
  if (state.status !== 'running') return;

  const delayMs = Math.max(
    1200,
    Math.round((state.evaluationIntervalSec * 1000) / Math.max(1, state.speedMultiplier))
  );

  demoTimer = setTimeout(() => {
    void (async () => {
      const current = demoController.getState();
      if (current.status !== 'running') return;

      const advanced = demoController.advanceStage();
      if (advanced) {
        await runEarlyWarningCycle('demo').catch((err) => {
          logger.warn('Demo early-warning tick failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
        scheduleNextDemoTick();
      }
    })();
  }, delayMs);
}

export async function controlSimulationService(params: {
  action: 'start' | 'pause' | 'resume' | 'reset' | 'replay' | 'select' | 'step';
  scenarioId?: ScenarioPresetId;
  speedMultiplier?: number;
  predictionWindowMin?: number;
  evaluationIntervalSec?: number;
}): Promise<{ simulation: SimulationStateDto; latestDemoCycle: EarlyWarningCycleSummary | null }> {
  const { action, scenarioId, speedMultiplier, predictionWindowMin, evaluationIntervalSec } =
    params;

  if (action === 'select' && scenarioId) {
    clearDemoTimer();
    demoController.selectScenario(scenarioId);
    await runEarlyWarningCycle('demo');
  } else if (action === 'start') {
    demoController.start({
      scenarioId,
      speedMultiplier,
      predictionWindowMin,
      evaluationIntervalSec,
    });
    await runEarlyWarningCycle('demo');
    scheduleNextDemoTick();
  } else if (action === 'pause') {
    clearDemoTimer();
    demoController.pause();
  } else if (action === 'resume') {
    demoController.resume();
    await runEarlyWarningCycle('demo');
    scheduleNextDemoTick();
  } else if (action === 'reset') {
    clearDemoTimer();
    demoController.reset();
    clearDemoResponseRecords();
    latestCycles.demo = null;
  } else if (action === 'replay') {
    clearDemoTimer();
    demoController.replay();
    clearDemoResponseRecords();
    await runEarlyWarningCycle('demo');
    scheduleNextDemoTick();
  } else if (action === 'step') {
    clearDemoTimer();
    demoController.advanceStage();
    await runEarlyWarningCycle('demo');
  }

  return {
    simulation: demoController.getState(),
    latestDemoCycle: latestCycles.demo,
  };
}

export function getEarlyWarningStatusService() {
  return {
    simulation: demoController.getState(),
    demo: latestCycles.demo,
    live: latestCycles.live,
    responses: {
      demo: listWarningResponseRecords('demo'),
      live: listWarningResponseRecords('live'),
    },
    metrics: {
      demo: computeOperationalResponseMetrics('demo'),
      live: computeOperationalResponseMetrics('live'),
    },
    scheduler: {
      liveActive: liveTimer !== null,
      liveIntervalSec,
      liveWindowMin,
    },
  };
}

export function startEarlyWarningScheduler(opts?: {
  intervalSec?: number;
  predictionWindowMin?: number;
}): void {
  if (liveTimer) return;
  liveIntervalSec = Math.max(10, opts?.intervalSec ?? 60);
  liveWindowMin = Math.max(30, opts?.predictionWindowMin ?? 180);

  liveTimer = setInterval(() => {
    void runEarlyWarningCycle('live').catch((err) => {
      logger.warn('Periodic live early-warning evaluation failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, liveIntervalSec * 1000);
}

export function stopEarlyWarningScheduler(): void {
  clearDemoTimer();
  if (liveTimer) {
    clearInterval(liveTimer);
    liveTimer = null;
  }
}

export function getDemoControllerForTest(): DemoScenarioController {
  return demoController;
}
