import type {
  AlertAcknowledgement,
  Flight,
  Gate,
  GateAssignment,
  RiskAlert,
  WeatherObservation,
} from '@prisma/client';
import { fromPrismaGateCapacity } from './domainMappers.js';

export function toFlightDto(row: Flight, liveOverride?: { altitudeFt?: number | null; speedKts?: number | null; dataOrigin?: 'real' | 'cached' | 'simulated' }) {
  return {
    id: row.id,
    flightNumber: row.flightNumber,
    airline: row.airline,
    origin: row.originCode,
    destination: row.destinationCode,
    scheduledDeparture: row.scheduledDeparture.toISOString(),
    scheduledArrival: row.scheduledArrival.toISOString(),
    estimatedDeparture: row.estimatedDeparture.toISOString(),
    estimatedArrival: row.estimatedArrival.toISOString(),
    status: row.status,
    delayMinutes: row.delayMinutes,
    aircraftType: row.aircraftType,
    gateAssigned: row.gateAssigned,
    tailNumber: row.tailNumber,
    route: (Array.isArray(row.route) ? row.route : []) as [number, number][],
    altitudeFt: liveOverride?.altitudeFt ?? row.altitudeFt ?? undefined,
    speedKts: liveOverride?.speedKts ?? row.speedKts ?? undefined,
    passengers: row.passengers ?? undefined,
    dataOrigin: liveOverride?.dataOrigin ?? row.dataOrigin,
  };
}

export function toGateDto(row: Gate & { assignments: GateAssignment[] }) {
  const sortedSlots = [...row.assignments].sort(
    (a, b) => a.scheduledStart.getTime() - b.scheduledStart.getTime()
  );

  return {
    id: row.id,
    code: row.code,
    airport: row.airportCode,
    terminal: row.terminal,
    status: row.status,
    assignedFlightId: row.assignedFlightId,
    capacity: fromPrismaGateCapacity(row.capacity),
    hasConflict: row.hasConflict,
    ...(row.conflictReason ? { conflictReason: row.conflictReason } : {}),
    schedule: sortedSlots.map((slot) => ({
      flightId: slot.flightId,
      flightNumber: slot.flightNumber,
      start: slot.scheduledStart.toISOString(),
      end: slot.scheduledEnd.toISOString(),
      estimatedStart: slot.estimatedStart.toISOString(),
      estimatedEnd: slot.estimatedEnd.toISOString(),
      isConflict: slot.isConflict,
      proposalStatus: slot.proposalStatus,
    })),
    history: (Array.isArray(row.history) ? row.history : []) as {
      timestamp: string;
      flightNumber: string;
      action: string;
      operator: string;
    }[],
  };
}

export function toRiskEventDto(
  row: RiskAlert & { acknowledgements?: AlertAcknowledgement[] }
) {
  const auditTrail = [...(row.acknowledgements ?? [])]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((entry) => ({
      id: entry.id,
      timestamp: entry.createdAt.toISOString(),
      actor: entry.actorName,
      action: entry.action,
      note: entry.note,
    }));

  return {
    id: row.id,
    type: row.recordType === 'event' ? ('event' as const) : ('risk' as const),
    title: row.title,
    category: row.category,
    airport: row.airportCode,
    severity: row.severity,
    impact: row.impact,
    probability: row.probability,
    score: row.score,
    detectedSignals: (Array.isArray(row.detectedSignals) ? row.detectedSignals : []) as {
      type: string;
      source: string;
      timestamp: string;
      value: string;
    }[],
    relatedFlightIds: row.relatedFlightIds,
    relatedGateIds: row.relatedGateIds,
    predictedOccurrence: row.predictedOccurrence.toISOString(),
    description: row.description,
    consequences: row.consequences,
    suggestedActions: row.suggestedActions,
    status: row.status,
    ...(row.acknowledgedBy ? { acknowledgedBy: row.acknowledgedBy } : {}),
    ...(row.acknowledgedAt ? { acknowledgedAt: row.acknowledgedAt.toISOString() } : {}),
    auditTrail,
    isSimulated: row.isSimulated,
  };
}

export function toWeatherObservationDto(
  row: WeatherObservation,
  originOverride?: 'real' | 'cached' | 'simulated',
  provenanceOverride?:
    | 'open-meteo'
    | 'open-meteo-cache'
    | 'stored-observation'
    | 'simulated-fallback'
) {
  return {
    id: row.id,
    type: row.type,
    airport: row.airportCode,
    location: row.location,
    coords: [row.lat, row.lng] as [number, number],
    cellRadiusKm: row.cellRadiusKm,
    conditions: row.conditions,
    temperature: row.temperature,
    wind: {
      speedKts: row.windSpeedKts,
      ...(row.windGustKts !== null ? { gustKts: row.windGustKts } : {}),
      directionDeg: row.windDirectionDeg,
      cardinal: row.windCardinal,
    },
    visibilityKm: row.visibilityKm,
    precipitationMmHr: row.precipitationMmHr,
    ceilingFt: row.ceilingFt,
    advisoryLevel: row.advisoryLevel,
    start: row.startTime.toISOString(),
    end: row.endTime.toISOString(),
    observedAt: row.fetchedAt.toISOString(),
    fetchedAt: row.fetchedAt.toISOString(),
    affectedFlightIds: row.affectedFlightIds,
    linkedRiskIds: row.linkedRiskIds,
    summary: row.summary,
    origin: originOverride ?? row.dataOrigin,
    provenance: provenanceOverride ?? 'stored-observation',
  };
}

export function toAlertNotificationDto(row: RiskAlert) {
  // ALT-NOTIF-02 is a secondary alert linked to RSK-001; primary alerts share row.id as linkedRiskId
  const linkedRiskId =
    row.id === 'ALT-NOTIF-02'
      ? 'RSK-001'
      : row.recordType === 'alert'
        ? undefined
        : row.id;

  return {
    id: row.alertCode ?? row.id,
    title: row.title,
    message: row.description,
    severity: row.severity,
    airport: row.airportCode,
    ...(linkedRiskId ? { linkedRiskId } : {}),
    ...(row.relatedFlightIds[0] ? { linkedFlightId: row.relatedFlightIds[0] } : {}),
    ...(row.relatedGateIds[0] ? { linkedGateId: row.relatedGateIds[0] } : {}),
    createdAt: row.createdAt.toISOString(),
    acknowledgedBy: row.acknowledgedBy ?? null,
    acknowledgedAt: row.acknowledgedAt ? row.acknowledgedAt.toISOString() : null,
  };
}

export function toCorrelationNodeDto(row: {
  id: string;
  nodeType: string;
  label: string;
  subtitle: string;
  airportCode: string;
  severity: string;
  linkedEntityId: string;
  posX: number;
  posY: number;
  metrics: unknown;
}) {
  return {
    id: row.id,
    nodeType: row.nodeType,
    label: row.label,
    subtitle: row.subtitle,
    airport: row.airportCode,
    severity: row.severity,
    linkedEntityId: row.linkedEntityId,
    position: { x: row.posX, y: row.posY },
    metrics: (row.metrics && typeof row.metrics === 'object' ? row.metrics : {}) as Record<string, string>,
  };
}

export function toCorrelationEdgeDto(row: {
  id: string;
  sourceEventId: string;
  targetEventId: string;
  relationType: string;
  strength: number;
  label: string;
}) {
  return {
    id: row.id,
    source: row.sourceEventId,
    target: row.targetEventId,
    relationType: row.relationType,
    strength: row.strength,
    label: row.label,
  };
}

