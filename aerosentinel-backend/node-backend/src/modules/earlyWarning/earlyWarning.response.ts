import type { Gate, GateAssignment, GateCapacity, RiskSeverity } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { emitToAirportRooms } from '../../sockets/socket.server.js';
import { AppError } from '../../utils/errors.js';
import {
  analyzeGateOverlaps,
  hasWindowOverlap,
  isCapacityCompatible,
} from '../gates/gates.conflict.js';
import { findGates } from '../gates/gates.repository.js';
import { loadCorrelationContext } from '../impactAnalysis/impactAnalysis.repository.js';
import { traverseDisruptionCascade } from '../impactAnalysis/propagation.engine.js';
import type {
  EarlyWarningEvaluationResult,
  OperationalMode,
} from './earlyWarning.types.js';

export type ResponseLifecycleState =
  | 'new_warning'
  | 'acknowledged'
  | 'under_review'
  | 'mitigation_proposed'
  | 'proposal_accepted'
  | 'proposal_rejected'
  | 'monitoring'
  | 'resolved';

export type MitigationCategory =
  | 'potential_flight_delay'
  | 'gate_conflict'
  | 'developing_weather_risk'
  | 'combined_weather_operational';

export interface StructuredMitigationRecommendation {
  id: string;
  category: MitigationCategory;
  title: string;
  rationale: string;
  triggeringFactors: string[];
  targetFlightId: string;
  targetFlightNumber: string;
  sourceGateId?: string;
  sourceGateCode?: string;
  targetGateId?: string;
  targetGateCode?: string;
  expectedBenefit: string;
  limitations: string;
  requiresOperatorApproval: true;
  feasible: boolean;
  feasibilityReason: string;
}

export interface MitigationProposalDto {
  id: string;
  recommendationId: string;
  title: string;
  type: 'gate_reassignment' | 'operational_advisory';
  targetFlightId: string;
  targetFlightNumber: string;
  sourceGateId?: string;
  sourceGateCode?: string;
  targetGateId?: string;
  targetGateCode?: string;
  rationale: string;
  status: 'pending' | 'accepted' | 'rejected' | 'revised';
  proposedBy: string;
  proposedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  feasible: boolean;
  feasibilityReason: string;
}

export interface ResponseTimelineEvent {
  id: string;
  stage:
    | 'warning_generated'
    | 'operator_notified'
    | 'alert_acknowledged'
    | 'mitigation_reviewed'
    | 'proposal_created'
    | 'proposal_decided'
    | 'impact_reassessed'
    | 'resolved';
  label: string;
  actor: string;
  timestamp: string;
  note?: string;
}

export interface ImpactBranchSnapshot {
  branch: 'baseline' | 'intervention';
  label: string;
  affectedFlightsCount: number;
  affectedFlightIds: string[];
  affectedGatesCount: number;
  affectedGateIds: string[];
  estimatedDownstreamDelayMinutes: number;
  gateConflictsCount: number;
  conflictingGateIds: string[];
  riskSeverity: RiskSeverity;
  computedAt: string;
}

export interface BaselineVsInterventionComparison {
  isSimulatedCounterfactual: true;
  scenarioId: string;
  scenarioLabel: string;
  proposalId: string;
  proposalTitle: string;
  baseline: ImpactBranchSnapshot;
  intervention: ImpactBranchSnapshot;
  deltas: {
    affectedFlightsDelta: number;
    affectedGatesDelta: number;
    estimatedDelayDeltaMinutes: number;
    gateConflictsDelta: number;
  };
  outcome: 'improved' | 'unchanged' | 'worsened';
  outcomeSummary: string;
}

export interface WarningResponseRecord {
  alertKey: string;
  alertId: string | null;
  flightId: string;
  flightNumber: string;
  airport: string;
  mode: OperationalMode;
  state: ResponseLifecycleState;
  createdAt: string;
  scheduledDeparture: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  firstReviewAt: string | null;
  firstProposalAt: string | null;
  decisionAt: string | null;
  resolvedAt: string | null;
  recommendations: StructuredMitigationRecommendation[];
  proposals: MitigationProposalDto[];
  timeline: ResponseTimelineEvent[];
  comparison: BaselineVsInterventionComparison | null;
}

export interface OperationalResponseMetricsDto {
  mode: OperationalMode;
  isSimulatedMetrics: boolean;
  totalWarnings: number;
  acknowledgedCount: number;
  underReviewOrProposedCount: number;
  acceptedProposalsCount: number;
  rejectedProposalsCount: number;
  resolvedCount: number;
  averageAlertLeadTimeMinutes: number | null;
  averageTimeToAcknowledgeSeconds: number | null;
  averageTimeToFirstReviewSeconds: number | null;
  averageTimeToProposalSeconds: number | null;
  availabilityNote: string;
}

interface DemoGateSlot {
  id: string;
  gateId: string;
  flightId: string;
  flightNumber: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  estimatedStart: Date;
  estimatedEnd: Date;
  isConflict: boolean;
}

interface DemoGateNode {
  id: string;
  code: string;
  airportCode: string;
  terminal: string;
  capacity: GateCapacity;
  assignments: DemoGateSlot[];
}

const responseRecords = new Map<string, WarningResponseRecord>();

function buildDemoGateNetworkForAirport(
  evaluation: EarlyWarningEvaluationResult
): DemoGateNode[] {
  const depMs = Date.parse(evaluation.scheduledDeparture);
  const start = new Date(depMs - 45 * 60 * 1000);
  const end = new Date(depMs);
  const overlapStart = new Date(depMs - 20 * 60 * 1000);
  const overlapEnd = new Date(depMs + 25 * 60 * 1000);

  return [
    {
      id: `SIM-GATE-${evaluation.origin}-A04`,
      code: 'A04',
      airportCode: evaluation.origin,
      terminal: 'Terminal 1',
      capacity: 'Widebody',
      assignments: [
        {
          id: `SIM-SLOT-${evaluation.flightId}-1`,
          gateId: `SIM-GATE-${evaluation.origin}-A04`,
          flightId: evaluation.flightId,
          flightNumber: evaluation.flightNumber,
          scheduledStart: start,
          scheduledEnd: end,
          estimatedStart: start,
          estimatedEnd: end,
          isConflict: true,
        },
        {
          id: `SIM-SLOT-${evaluation.origin}-INBOUND`,
          gateId: `SIM-GATE-${evaluation.origin}-A04`,
          flightId: `DEMO-${evaluation.origin}-INB`,
          flightNumber: 'INB-902',
          scheduledStart: overlapStart,
          scheduledEnd: overlapEnd,
          estimatedStart: overlapStart,
          estimatedEnd: overlapEnd,
          isConflict: true,
        },
      ],
    },
    {
      id: `SIM-GATE-${evaluation.origin}-A08`,
      code: 'A08',
      airportCode: evaluation.origin,
      terminal: 'Terminal 1',
      capacity: 'Widebody',
      assignments: [],
    },
    {
      id: `SIM-GATE-${evaluation.origin}-B02`,
      code: 'B02',
      airportCode: evaluation.origin,
      terminal: 'Terminal 1',
      capacity: 'Narrowbody',
      assignments: [],
    },
  ];
}

function asPrismaGateTuple(node: DemoGateNode): Gate & { assignments: GateAssignment[] } {
  const analysis = analyzeGateOverlaps(node.assignments);
  return {
    id: node.id,
    code: node.code,
    airportCode: node.airportCode,
    terminal: node.terminal,
    status: analysis.conflictingAssignmentIds.size > 0 ? 'conflict' : node.assignments.length > 0 ? 'occupied' : 'free',
    assignedFlightId: node.assignments[0]?.flightId ?? null,
    capacity: node.capacity,
    hasConflict: analysis.conflictingAssignmentIds.size > 0,
    conflictReason: analysis.conflictReason,
    history: [],
    updatedAt: new Date(),
    assignments: node.assignments.map((slot) => ({
      ...slot,
      isConflict: analysis.conflictingAssignmentIds.has(slot.id),
      proposalStatus: 'CONFIRMED',
      proposedBy: null,
      reason: null,
      createdAt: new Date(),
    })),
  };
}

export async function buildContextAwareRecommendations(
  evaluation: EarlyWarningEvaluationResult
): Promise<StructuredMitigationRecommendation[]> {
  const recs: StructuredMitigationRecommendation[] = [];
  const factors = evaluation.contributingSignals;
  const hasWeatherSignal = factors.some(
    (f) =>
      f.toLowerCase().includes('visibility') ||
      f.toLowerCase().includes('wind') ||
      f.toLowerCase().includes('precipitation')
  );

  // 1. Check live/DB gate conflicts or demo synthetic gate stand overlap
  let gates: (Gate & { assignments: GateAssignment[] })[] = [];
  if (evaluation.mode === 'live') {
    try {
      gates = await findGates({ airport: evaluation.origin });
    } catch {
      gates = [];
    }
  } else {
    gates = buildDemoGateNetworkForAirport(evaluation).map(asPrismaGateTuple);
  }

  const conflictingGate = gates.find((g) => {
    const overlap = analyzeGateOverlaps(g.assignments);
    const hasFlight = g.assignments.some((a) => a.flightId === evaluation.flightId);
    return (
      (g.hasConflict || overlap.conflictingAssignmentIds.size > 0) &&
      (hasFlight || evaluation.mode === 'demo')
    );
  });

  if (conflictingGate) {
    const movingSlot =
      conflictingGate.assignments.find((a) => a.flightId === evaluation.flightId) ??
      conflictingGate.assignments[0];
    const compatibleAlternatives = gates.filter(
      (other) =>
        other.id !== conflictingGate.id &&
        other.airportCode === conflictingGate.airportCode &&
        isCapacityCompatible(conflictingGate.capacity, other.capacity) &&
        (!movingSlot || !hasWindowOverlap(movingSlot, other.assignments))
    );

    const bestTarget = compatibleAlternatives[0];
    recs.push({
      id: `REC-GATE-${evaluation.flightId}`,
      category: 'gate_conflict',
      title: bestTarget
        ? `Advisory Gate Reassignment: ${conflictingGate.code} → ${bestTarget.code}`
        : `Inspect Gate Conflict on ${conflictingGate.code}`,
      rationale:
        conflictingGate.conflictReason ??
        `Turnaround overlap detected on gate ${conflictingGate.code} at ${evaluation.origin}.`,
      triggeringFactors: [
        ...factors.slice(0, 3),
        `Gate ${conflictingGate.code} (${conflictingGate.capacity}) overlap`,
      ],
      targetFlightId: evaluation.flightId,
      targetFlightNumber: evaluation.flightNumber,
      sourceGateId: conflictingGate.id,
      sourceGateCode: conflictingGate.code,
      ...(bestTarget ? { targetGateId: bestTarget.id, targetGateCode: bestTarget.code } : {}),
      expectedBenefit: bestTarget
        ? `Resolves turnaround overlap on ${conflictingGate.code} by moving ${evaluation.flightNumber} to compatible ${bestTarget.capacity} stand ${bestTarget.code} (modeled advisory only).`
        : 'No compatible conflict-free stand automatically identified; manual stand planning required.',
      limitations:
        evaluation.mode === 'demo'
          ? 'Evaluated against isolated synthetic gate schedule; does not modify real airport stands.'
          : 'Advisory proposal only; requires authorized airport ramp/ATC clearance before execution.',
      requiresOperatorApproval: true,
      feasible: Boolean(bestTarget),
      feasibilityReason: bestTarget
        ? `Target gate ${bestTarget.code} is ${bestTarget.capacity}-compatible with zero turnaround overlap.`
        : 'No conflict-free compatible alternative stand available.',
    });
  }

  // 2. Delay / turnaround readiness recommendation
  if (evaluation.predictedDelayMinutes >= 15) {
    recs.push({
      id: `REC-DELAY-${evaluation.flightId}`,
      category: 'potential_flight_delay',
      title: `Pre-Departure Readiness & Turnaround Buffer Review (${evaluation.predictedDelayMinutes}m est.)`,
      rationale: `Trained delay model estimates ${evaluation.predictedDelayMinutes} min departure delay (${evaluation.delayClass}) for ${evaluation.flightNumber}.`,
      triggeringFactors: factors,
      targetFlightId: evaluation.flightId,
      targetFlightNumber: evaluation.flightNumber,
      expectedBenefit:
        'Allows early ground-handling coordination and downstream connection triage before departure bank congestion.',
      limitations:
        'Delay estimate is derived from historical dataset patterns (MAE ~21.2m) and does not guarantee actual departure delay.',
      requiresOperatorApproval: true,
      feasible: true,
      feasibilityReason: 'Operational readiness and buffer review is always actionable.',
    });
  }

  // 3. Weather or combined operational recommendation
  if (hasWeatherSignal || evaluation.anomalyFlag) {
    const isCombined = hasWeatherSignal && (Boolean(conflictingGate) || evaluation.anomalyFlag);
    recs.push({
      id: `REC-WX-${evaluation.flightId}`,
      category: isCombined ? 'combined_weather_operational' : 'developing_weather_risk',
      title: isCombined
        ? `Combined Weather & Hub Exposure Triage (${evaluation.origin})`
        : `Weather Forecast & Schedule Exposure Review (${evaluation.origin})`,
      rationale: evaluation.anomalyFlag
        ? `IsolationForest flagged anomalous operating conditions alongside ${evaluation.predictedRiskSeverity} risk (${evaluation.compositeScore}/100).`
        : `Developing weather indicators triggered ${evaluation.warningSeverity} risk classification at ${evaluation.origin}.`,
      triggeringFactors: factors,
      targetFlightId: evaluation.flightId,
      targetFlightNumber: evaluation.flightNumber,
      expectedBenefit:
        'Supports proactive crew/dispatch briefing and early identification of exposed downstream flights.',
      limitations:
        evaluation.mode === 'demo'
          ? 'Based on synthetic scenario weather progression.'
          : 'Open-Meteo visibility is model-derived and not certified airport RVR.',
      requiresOperatorApproval: true,
      feasible: true,
      feasibilityReason: 'Advisory weather monitoring and exposure check.',
    });
  }

  return recs;
}

export async function ensureWarningResponseRecord(params: {
  evaluation: EarlyWarningEvaluationResult;
  scenarioId?: string;
}): Promise<WarningResponseRecord> {
  const { evaluation } = params;
  const alertKey = evaluation.alertCode ?? `EW-${evaluation.mode.toUpperCase()}-${evaluation.flightId}`;
  const existing = responseRecords.get(alertKey);
  const recommendations = await buildContextAwareRecommendations(evaluation);

  if (existing) {
    existing.recommendations = recommendations;
    existing.alertId = evaluation.alertId ?? existing.alertId;
    return existing;
  }

  const nowIso = evaluation.predictedAt || new Date().toISOString();
  const record: WarningResponseRecord = {
    alertKey,
    alertId: evaluation.alertId,
    flightId: evaluation.flightId,
    flightNumber: evaluation.flightNumber,
    airport: evaluation.origin,
    mode: evaluation.mode,
    state: 'new_warning',
    createdAt: nowIso,
    scheduledDeparture: evaluation.scheduledDeparture,
    acknowledgedAt: null,
    acknowledgedBy: null,
    firstReviewAt: null,
    firstProposalAt: null,
    decisionAt: null,
    resolvedAt: null,
    recommendations,
    proposals: [],
    timeline: [
      {
        id: `TL-GEN-${Date.now()}`,
        stage: 'warning_generated',
        label: 'Early warning generated by ML pipeline',
        actor: `${evaluation.modelName} (${evaluation.predictionSource})`,
        timestamp: nowIso,
        note: `Delay ${evaluation.predictedDelayMinutes}m · Risk ${evaluation.warningSeverity} (${evaluation.compositeScore})`,
      },
      {
        id: `TL-NOTIF-${Date.now()}`,
        stage: 'operator_notified',
        label: 'Operator notified via dashboard & Socket.IO',
        actor: 'AeroSentinel Alert Dispatcher',
        timestamp: nowIso,
      },
    ],
    comparison: null,
  };

  responseRecords.set(alertKey, record);
  return record;
}

export function getWarningResponseRecord(alertKey: string): WarningResponseRecord | null {
  return responseRecords.get(alertKey) ?? null;
}

export function listWarningResponseRecords(mode?: OperationalMode): WarningResponseRecord[] {
  const all = [...responseRecords.values()];
  return mode ? all.filter((r) => r.mode === mode) : all;
}

export function clearDemoResponseRecords(): void {
  for (const [key, rec] of responseRecords.entries()) {
    if (rec.mode === 'demo') {
      responseRecords.delete(key);
    }
  }
}

async function persistAuditStep(params: {
  alertId: string | null;
  userId?: string;
  operatorName: string;
  action: 'acknowledged' | 'mitigation_proposed' | 'resolved';
  note: string;
  nextRiskStatus?: 'acknowledged' | 'resolved';
}) {
  if (!params.alertId || typeof prisma.riskAlert?.findUnique !== 'function') return;
  try {
    const existing = await prisma.riskAlert.findUnique({ where: { id: params.alertId } });
    if (!existing) return;
    const now = new Date();
    await prisma.riskAlert.update({
      where: { id: existing.id },
      data: {
        ...(params.nextRiskStatus ? { status: params.nextRiskStatus } : {}),
        ...(params.action === 'acknowledged' && !existing.acknowledgedAt
          ? { acknowledgedBy: params.operatorName, acknowledgedAt: now }
          : {}),
        acknowledgements: {
          create: {
            userId: params.userId ?? null,
            actorName: params.operatorName,
            action: params.action,
            note: params.note,
            createdAt: now,
          },
        },
      },
    });
  } catch {
    // Preserve response flow if alert record is mocked or absent in unit tests
  }
}

async function computeSimulatedCounterfactual(params: {
  record: WarningResponseRecord;
  proposal: MitigationProposalDto;
  scenarioId: string;
  scenarioLabel: string;
}): Promise<BaselineVsInterventionComparison> {
  const { record, proposal, scenarioId, scenarioLabel } = params;
  const nowIso = new Date().toISOString();

  // Build deterministic initial synthetic gate network (Baseline)
  const syntheticEvalSeed: EarlyWarningEvaluationResult = {
    flightId: record.flightId,
    flightNumber: record.flightNumber,
    airline: 'Indigo',
    origin: record.airport,
    destination: 'VIDP',
    scheduledDeparture: record.scheduledDeparture,
    mode: record.mode,
    predictedDelayMinutes: 25,
    delayClass: 'delayed',
    delayProbability: 0.75,
    predictedRiskSeverity: 'high',
    riskProbability: 0.75,
    compositeScore: 70,
    anomalyFlag: false,
    anomalyScore: 0,
    qualifiesForWarning: true,
    warningSeverity: 'high',
    contributingSignals: [],
    recommendations: [],
    inputProvenance: 'simulated',
    modelTrainingProvenance: 'historical',
    predictionSource: 'ml',
    syntheticTraining: false,
    modelName: 'delay-rf-v1',
    modelVersion: '2.1.0-indian-aviation-live19',
    predictedAt: record.createdAt,
    alertId: record.alertId,
    alertCode: record.alertKey,
    alertAction: 'created',
    downstreamImpact: null,
  };

  const baselineGates = buildDemoGateNetworkForAirport(syntheticEvalSeed);
  const interventionGates = structuredClone(baselineGates).map((g) => ({
    ...g,
    assignments: g.assignments.map((a) => ({
      ...a,
      scheduledStart: new Date(a.scheduledStart),
      scheduledEnd: new Date(a.scheduledEnd),
      estimatedStart: new Date(a.estimatedStart),
      estimatedEnd: new Date(a.estimatedEnd),
    })),
  }));

  // Load correlation graph for BFS cascade (read-only)
  let context: Awaited<ReturnType<typeof loadCorrelationContext>> | null = null;
  try {
    context = await loadCorrelationContext(record.airport);
  } catch {
    context = null;
  }

  const trigger =
    context?.nodes.find((n) => n.linkedEntityId === record.flightId) ??
    context?.nodes.find(
      (n) =>
        n.airportCode === record.airport &&
        (n.nodeType === 'weather' || n.nodeType === 'risk')
    ) ??
    context?.nodes[0];

  const baselineCascade =
    context && trigger
      ? traverseDisruptionCascade({
          triggerId: trigger.id,
          nodes: context.nodes,
          edges: context.edges,
          risks: context.risks,
          flights: context.flights,
        })
      : null;

  const baselineConflictingGates = baselineGates.filter(
    (g) => analyzeGateOverlaps(g.assignments).conflictingAssignmentIds.size > 0
  );
  const baselineAffectedFlightSet = new Set<string>([
    record.flightId,
    ...(baselineCascade?.affectedFlightIds ?? []),
    ...baselineConflictingGates.flatMap((g) => g.assignments.map((a) => a.flightId)),
  ]);
  const baselineAffectedGateSet = new Set<string>([
    ...(baselineCascade?.affectedGateIds ?? []),
    ...baselineConflictingGates.map((g) => g.id),
  ]);
  const baselineOverlapMin = baselineGates.reduce(
    (acc, g) => acc + analyzeGateOverlaps(g.assignments).overlapMinutes,
    0
  );
  const baselineDelayMin = (baselineCascade?.totalDelayMinutes ?? 0) + baselineOverlapMin;

  const baseline: ImpactBranchSnapshot = {
    branch: 'baseline',
    label: 'Baseline (No Intervention)',
    affectedFlightsCount: baselineAffectedFlightSet.size,
    affectedFlightIds: [...baselineAffectedFlightSet],
    affectedGatesCount: baselineAffectedGateSet.size,
    affectedGateIds: [...baselineAffectedGateSet],
    estimatedDownstreamDelayMinutes: baselineDelayMin,
    gateConflictsCount: baselineConflictingGates.length,
    conflictingGateIds: baselineConflictingGates.map((g) => g.id),
    riskSeverity: baselineCascade?.impactSeverity ?? 'high',
    computedAt: nowIso,
  };

  // Apply operator-selected proposal ONLY to isolated simulated gate state
  let interventionApplied = false;
  if (
    proposal.type === 'gate_reassignment' &&
    proposal.sourceGateId &&
    proposal.targetGateId
  ) {
    const src = interventionGates.find((g) => g.id === proposal.sourceGateId);
    const tgt = interventionGates.find((g) => g.id === proposal.targetGateId);
    if (src && tgt && isCapacityCompatible(src.capacity, tgt.capacity)) {
      const slotIdx = src.assignments.findIndex((a) => a.flightId === proposal.targetFlightId);
      if (slotIdx >= 0) {
        const slot = src.assignments[slotIdx];
        if (!hasWindowOverlap(slot, tgt.assignments)) {
          src.assignments.splice(slotIdx, 1);
          tgt.assignments.push({ ...slot, gateId: tgt.id, isConflict: false });
          interventionApplied = true;
        }
      }
    }
  }

  const interventionConflictingGates = interventionGates.filter(
    (g) => analyzeGateOverlaps(g.assignments).conflictingAssignmentIds.size > 0
  );
  const interventionOverlapMin = interventionGates.reduce(
    (acc, g) => acc + analyzeGateOverlaps(g.assignments).overlapMinutes,
    0
  );

  // If gate conflict was resolved, downstream cascade excludes resolved gate-conflict edges
  const filteredEdges =
    interventionApplied && context
      ? context.edges.filter((e) => e.relationType !== 'conflicts_with')
      : (context?.edges ?? []);

  const interventionCascade =
    context && trigger
      ? traverseDisruptionCascade({
          triggerId: trigger.id,
          nodes: context.nodes,
          edges: filteredEdges,
          risks: context.risks,
          flights: context.flights,
        })
      : null;

  const interventionAffectedFlightSet = new Set<string>([
    ...(interventionCascade?.affectedFlightIds ?? []),
    ...interventionConflictingGates.flatMap((g) => g.assignments.map((a) => a.flightId)),
  ]);
  const interventionAffectedGateSet = new Set<string>([
    ...(interventionCascade?.affectedGateIds ?? []),
    ...interventionConflictingGates.map((g) => g.id),
  ]);
  const interventionDelayMin =
    (interventionCascade?.totalDelayMinutes ?? 0) + interventionOverlapMin;

  const intervention: ImpactBranchSnapshot = {
    branch: 'intervention',
    label: 'Proactive Intervention (Isolated Simulated State)',
    affectedFlightsCount: interventionAffectedFlightSet.size,
    affectedFlightIds: [...interventionAffectedFlightSet],
    affectedGatesCount: interventionAffectedGateSet.size,
    affectedGateIds: [...interventionAffectedGateSet],
    estimatedDownstreamDelayMinutes: interventionDelayMin,
    gateConflictsCount: interventionConflictingGates.length,
    conflictingGateIds: interventionConflictingGates.map((g) => g.id),
    riskSeverity:
      interventionConflictingGates.length === 0 && interventionDelayMin < baselineDelayMin
        ? 'medium'
        : (interventionCascade?.impactSeverity ?? 'high'),
    computedAt: nowIso,
  };

  const affectedFlightsDelta =
    intervention.affectedFlightsCount - baseline.affectedFlightsCount;
  const affectedGatesDelta =
    intervention.affectedGatesCount - baseline.affectedGatesCount;
  const estimatedDelayDeltaMinutes =
    intervention.estimatedDownstreamDelayMinutes - baseline.estimatedDownstreamDelayMinutes;
  const gateConflictsDelta =
    intervention.gateConflictsCount - baseline.gateConflictsCount;

  const outcome: BaselineVsInterventionComparison['outcome'] =
    gateConflictsDelta < 0 || estimatedDelayDeltaMinutes < 0 || affectedFlightsDelta < 0
      ? 'improved'
      : gateConflictsDelta > 0 || estimatedDelayDeltaMinutes > 0
        ? 'worsened'
        : 'unchanged';

  const outcomeSummary =
    outcome === 'improved'
      ? `Simulated counterfactual shows ${Math.abs(gateConflictsDelta)} fewer gate conflict(s) and ${Math.abs(estimatedDelayDeltaMinutes)} min lower modeled downstream delay.`
      : outcome === 'unchanged'
        ? 'Selected advisory action did not reduce modeled gate conflicts or downstream delay in the current scenario.'
        : 'Simulated intervention increased modeled overlap or downstream exposure.';

  return {
    isSimulatedCounterfactual: true,
    scenarioId,
    scenarioLabel,
    proposalId: proposal.id,
    proposalTitle: proposal.title,
    baseline,
    intervention,
    deltas: {
      affectedFlightsDelta,
      affectedGatesDelta,
      estimatedDelayDeltaMinutes,
      gateConflictsDelta,
    },
    outcome,
    outcomeSummary,
  };
}

export async function transitionWarningResponseService(params: {
  alertKey: string;
  action:
    | 'acknowledge'
    | 'review'
    | 'propose_mitigation'
    | 'accept_proposal'
    | 'reject_proposal'
    | 'revise_proposal'
    | 'monitor'
    | 'resolve';
  operatorName: string;
  userId?: string;
  recommendationId?: string;
  proposalId?: string;
  targetGateId?: string;
  note?: string;
  scenarioId?: string;
  scenarioLabel?: string;
}): Promise<WarningResponseRecord> {
  const record = responseRecords.get(params.alertKey);
  if (!record) {
    throw new AppError(404, 'RESPONSE_RECORD_NOT_FOUND', `Warning "${params.alertKey}" not found.`);
  }

  const nowIso = new Date().toISOString();

  if (params.action === 'acknowledge') {
    record.state = 'acknowledged';
    record.acknowledgedAt = record.acknowledgedAt ?? nowIso;
    record.acknowledgedBy = params.operatorName;
    record.timeline.push({
      id: `TL-${Date.now()}`,
      stage: 'alert_acknowledged',
      label: 'Alert acknowledged by operator',
      actor: params.operatorName,
      timestamp: nowIso,
      note: params.note,
    });
    await persistAuditStep({
      alertId: record.alertId,
      userId: params.userId,
      operatorName: params.operatorName,
      action: 'acknowledged',
      note: params.note ?? 'Early warning acknowledged.',
      nextRiskStatus: 'acknowledged',
    });
    emitToAirportRooms(record.airport, 'risk:acknowledged', {
      id: record.alertId ?? record.alertKey,
      status: 'acknowledged',
      acknowledgedBy: params.operatorName,
      acknowledgedAt: nowIso,
    });
  } else if (params.action === 'review') {
    record.state = 'under_review';
    record.acknowledgedAt = record.acknowledgedAt ?? nowIso;
    record.acknowledgedBy = record.acknowledgedBy ?? params.operatorName;
    record.firstReviewAt = record.firstReviewAt ?? nowIso;
    record.timeline.push({
      id: `TL-${Date.now()}`,
      stage: 'mitigation_reviewed',
      label: 'Operator reviewed risk explanation & recommendations',
      actor: params.operatorName,
      timestamp: nowIso,
      note: params.note,
    });
  } else if (params.action === 'propose_mitigation') {
    const rec =
      record.recommendations.find((r) => r.id === params.recommendationId) ??
      record.recommendations[0];
    if (!rec) {
      throw new AppError(400, 'NO_RECOMMENDATION', 'No eligible mitigation recommendation found.');
    }

    const chosenTargetGateId = params.targetGateId ?? rec.targetGateId;
    if (rec.category === 'gate_conflict' && chosenTargetGateId && rec.sourceGateId === chosenTargetGateId) {
      throw new AppError(400, 'SAME_GATE_REASSIGNMENT', 'Target gate must differ from source gate.');
    }
    if (rec.category === 'gate_conflict' && !rec.feasible && !params.targetGateId) {
      throw new AppError(409, 'INFEASIBLE_MITIGATION', rec.feasibilityReason);
    }

    const proposal: MitigationProposalDto = {
      id: `PROP-${Date.now()}`,
      recommendationId: rec.id,
      title: rec.title,
      type: rec.category === 'gate_conflict' ? 'gate_reassignment' : 'operational_advisory',
      targetFlightId: rec.targetFlightId,
      targetFlightNumber: rec.targetFlightNumber,
      sourceGateId: rec.sourceGateId,
      sourceGateCode: rec.sourceGateCode,
      targetGateId: chosenTargetGateId,
      targetGateCode: rec.targetGateCode,
      rationale: params.note?.trim() || rec.rationale,
      status: 'pending',
      proposedBy: params.operatorName,
      proposedAt: nowIso,
      feasible: rec.feasible,
      feasibilityReason: rec.feasibilityReason,
    };

    record.proposals.push(proposal);
    record.state = 'mitigation_proposed';
    record.acknowledgedAt = record.acknowledgedAt ?? nowIso;
    record.firstReviewAt = record.firstReviewAt ?? nowIso;
    record.firstProposalAt = record.firstProposalAt ?? nowIso;
    record.timeline.push({
      id: `TL-${Date.now()}`,
      stage: 'proposal_created',
      label: `Mitigation proposal created: ${proposal.title}`,
      actor: params.operatorName,
      timestamp: nowIso,
      note: proposal.rationale,
    });

    await persistAuditStep({
      alertId: record.alertId,
      userId: params.userId,
      operatorName: params.operatorName,
      action: 'mitigation_proposed',
      note: `Proposed: ${proposal.title}`,
    });
  } else if (
    params.action === 'accept_proposal' ||
    params.action === 'reject_proposal' ||
    params.action === 'revise_proposal'
  ) {
    const proposal =
      record.proposals.find((p) => p.id === params.proposalId) ??
      record.proposals[record.proposals.length - 1];
    if (!proposal) {
      throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'No mitigation proposal found to review.');
    }

    if (params.action === 'accept_proposal' && !proposal.feasible) {
      throw new AppError(409, 'INFEASIBLE_PROPOSAL', proposal.feasibilityReason);
    }

    proposal.status =
      params.action === 'accept_proposal'
        ? 'accepted'
        : params.action === 'reject_proposal'
          ? 'rejected'
          : 'revised';
    proposal.reviewedBy = params.operatorName;
    proposal.reviewedAt = nowIso;
    proposal.reviewNote = params.note;
    record.decisionAt = nowIso;
    record.state =
      params.action === 'accept_proposal'
        ? 'proposal_accepted'
        : params.action === 'reject_proposal'
          ? 'proposal_rejected'
          : 'under_review';

    record.timeline.push({
      id: `TL-${Date.now()}`,
      stage: 'proposal_decided',
      label: `Proposal ${proposal.status}: ${proposal.title}`,
      actor: params.operatorName,
      timestamp: nowIso,
      note: params.note,
    });

    if (params.action === 'accept_proposal' && record.mode === 'demo') {
      record.comparison = await computeSimulatedCounterfactual({
        record,
        proposal,
        scenarioId: params.scenarioId ?? 'demo',
        scenarioLabel: params.scenarioLabel ?? 'Demo Scenario',
      });
      record.timeline.push({
        id: `TL-REASSESS-${Date.now()}`,
        stage: 'impact_reassessed',
        label: 'Simulated baseline vs intervention impact reassessed',
        actor: 'AeroSentinel Counterfactual Engine',
        timestamp: new Date().toISOString(),
        note: record.comparison.outcomeSummary,
      });
    }
  } else if (params.action === 'monitor') {
    record.state = 'monitoring';
    record.timeline.push({
      id: `TL-${Date.now()}`,
      stage: 'impact_reassessed',
      label: 'Continued operational monitoring selected',
      actor: params.operatorName,
      timestamp: nowIso,
      note: params.note,
    });
  } else if (params.action === 'resolve') {
    record.state = 'resolved';
    record.resolvedAt = nowIso;
    record.timeline.push({
      id: `TL-${Date.now()}`,
      stage: 'resolved',
      label: 'Early warning resolved after operator review',
      actor: params.operatorName,
      timestamp: nowIso,
      note: params.note,
    });
    await persistAuditStep({
      alertId: record.alertId,
      userId: params.userId,
      operatorName: params.operatorName,
      action: 'resolved',
      note: params.note ?? 'Resolved via Operational Response Workspace.',
      nextRiskStatus: 'resolved',
    });
    emitToAirportRooms(record.airport, 'risk:acknowledged', {
      id: record.alertId ?? record.alertKey,
      status: 'resolved',
      acknowledgedBy: params.operatorName,
      acknowledgedAt: nowIso,
    });
  }

  return record;
}

export function computeOperationalResponseMetrics(
  mode: OperationalMode
): OperationalResponseMetricsDto {
  const records = listWarningResponseRecords(mode);
  const acked = records.filter((r) => r.acknowledgedAt !== null);
  const reviewed = records.filter((r) => r.firstReviewAt !== null);
  const proposed = records.filter((r) => r.firstProposalAt !== null);
  const resolved = records.filter((r) => r.resolvedAt !== null);
  const allProposals = records.flatMap((r) => r.proposals);

  const avgDiff = (pairs: Array<[string | null, string | null]>, divisorMs: number): number | null => {
    const diffs: number[] = [];
    for (const [startIso, endIso] of pairs) {
      if (!startIso || !endIso) continue;
      const startMs = Date.parse(startIso);
      const endMs = Date.parse(endIso);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
        diffs.push((endMs - startMs) / divisorMs);
      }
    }
    if (diffs.length === 0) return null;
    return Number((diffs.reduce((a, b) => a + b, 0) / diffs.length).toFixed(1));
  };

  return {
    mode,
    isSimulatedMetrics: mode === 'demo',
    totalWarnings: records.length,
    acknowledgedCount: acked.length,
    underReviewOrProposedCount: records.filter(
      (r) =>
        r.state === 'under_review' ||
        r.state === 'mitigation_proposed' ||
        r.state === 'proposal_accepted'
    ).length,
    acceptedProposalsCount: allProposals.filter((p) => p.status === 'accepted').length,
    rejectedProposalsCount: allProposals.filter((p) => p.status === 'rejected').length,
    resolvedCount: resolved.length,
    averageAlertLeadTimeMinutes: avgDiff(
      records.map((r) => [r.createdAt, r.scheduledDeparture]),
      60000
    ),
    averageTimeToAcknowledgeSeconds: avgDiff(
      records.map((r) => [r.createdAt, r.acknowledgedAt]),
      1000
    ),
    averageTimeToFirstReviewSeconds: avgDiff(
      records.map((r) => [r.createdAt, r.firstReviewAt]),
      1000
    ),
    averageTimeToProposalSeconds: avgDiff(
      records.map((r) => [r.createdAt, r.firstProposalAt]),
      1000
    ),
    availabilityNote:
      records.length === 0
        ? 'No recorded warnings yet in this mode; metrics will populate from actual timestamps.'
        : mode === 'demo'
          ? 'Simulated response metrics calculated from recorded Demo Scenario timestamps.'
          : 'Live response metrics calculated strictly from recorded operator timestamps.',
  };
}
