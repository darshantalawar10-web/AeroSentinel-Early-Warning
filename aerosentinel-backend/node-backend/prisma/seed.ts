import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import {
  Prisma,
  PrismaClient,
  type AuditAction,
  type CorrelationNodeType,
  type CorrelationRelationType,
  type FlightStatus,
  type GateStatus,
  type ImpactLevel,
  type RiskCategory,
  type RiskSeverity,
  type RiskStatus,
  type WeatherAdvisoryLevel,
  type WeatherObservationType,
} from '@prisma/client';
import {
  RISK_TO_PRIMARY_ALERT_CODE,
  deterministicAuditId,
  deterministicGateAssignmentId,
  toPrismaGateCapacity,
} from '../src/utils/domainMappers.js';

interface AirportJson {
  code: string;
  iata: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  timezone: string;
  activeRunways: string[];
}

interface FlightJson {
  id: string;
  flightNumber: string;
  airline: string;
  origin: string;
  destination: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  estimatedDeparture: string;
  estimatedArrival: string;
  status: FlightStatus;
  delayMinutes: number;
  aircraftType: string;
  gateAssigned: string;
  tailNumber: string;
  altitudeFt?: number;
  speedKts?: number;
  passengers?: number;
  route: [number, number][];
}

interface GateScheduleJson {
  flightId: string;
  flightNumber: string;
  start: string;
  end: string;
  estimatedStart?: string;
  estimatedEnd?: string;
  isConflict?: boolean;
}

interface GateJson {
  id: string;
  code: string;
  airport: string;
  terminal: string;
  status: GateStatus;
  assignedFlightId: string | null;
  capacity: string;
  hasConflict: boolean;
  conflictReason?: string;
  schedule: GateScheduleJson[];
  history: Record<string, unknown>[];
}

interface WeatherJson {
  id: string;
  type: WeatherObservationType;
  airport: string;
  location: string;
  coords: [number, number];
  cellRadiusKm: number;
  conditions: string;
  temperature: number;
  wind: {
    speedKts: number;
    gustKts?: number;
    directionDeg: number;
    cardinal: string;
  };
  visibilityKm: number;
  precipitationMmHr: number;
  ceilingFt: number;
  advisoryLevel: WeatherAdvisoryLevel;
  start: string;
  end: string;
  affectedFlightIds: string[];
  linkedRiskIds: string[];
  summary: string;
}

interface RiskJson {
  id: string;
  type: 'risk' | 'event';
  title: string;
  category: RiskCategory;
  airport: string;
  severity: RiskSeverity;
  impact: ImpactLevel;
  probability: number;
  score: number;
  detectedSignals: Record<string, unknown>[];
  relatedFlightIds: string[];
  relatedGateIds: string[];
  predictedOccurrence: string;
  description: string;
  consequences: string[];
  suggestedActions: string[];
  status: RiskStatus;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  auditTrail: {
    id: string;
    timestamp: string;
    actor: string;
    action: AuditAction;
    note: string;
  }[];
}

interface NotificationJson {
  id: string;
  title: string;
  message: string;
  severity: RiskSeverity;
  airport: string;
  linkedRiskId?: string;
  linkedFlightId?: string;
  linkedGateId?: string;
  createdAt: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
}

interface CorrelationJson {
  nodes: {
    id: string;
    nodeType: CorrelationNodeType;
    label: string;
    subtitle: string;
    airport: string;
    severity: RiskSeverity;
    linkedEntityId: string;
    position: { x: number; y: number };
    metrics: Record<string, string>;
  }[];
  edges: {
    id: string;
    source: string;
    target: string;
    relationType: CorrelationRelationType;
    strength: number;
    label: string;
  }[];
}

export interface SeedSummary {
  users: number;
  airports: number;
  flights: number;
  gates: number;
  gateAssignments: number;
  weatherObservations: number;
  operationalEvents: number;
  eventCorrelations: number;
  riskAlerts: number;
  acknowledgements: number;
  disruptionImpacts: number;
  predictionRecords: number;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../../src/data');

function readJson<T>(dataDir: string, fileName: string): T {
  const fullPath = path.join(dataDir, fileName);
  const raw = fs.readFileSync(fullPath, 'utf-8');
  return JSON.parse(raw) as T;
}

export function loadFrontendSeedDatasets(dataDir = DEFAULT_DATA_DIR) {
  return {
    airports: readJson<AirportJson[]>(dataDir, 'airports.json'),
    flights: readJson<FlightJson[]>(dataDir, 'flights.json'),
    gates: readJson<GateJson[]>(dataDir, 'gates.json'),
    weather: readJson<WeatherJson[]>(dataDir, 'weather.json'),
    risks: readJson<RiskJson[]>(dataDir, 'risks.json'),
    notifications: readJson<NotificationJson[]>(dataDir, 'notifications.json'),
    correlation: readJson<CorrelationJson>(dataDir, 'correlation.json'),
  };
}

export async function seedDatabase(
  client: PrismaClient,
  dataDir = DEFAULT_DATA_DIR
): Promise<SeedSummary> {
  const datasets = loadFrontendSeedDatasets(dataDir);

  // 1. Seed default administrator & operator accounts (for JWT auth in Stage 5+)
  const adminPasswordHash = await bcrypt.hash('AeroAdmin2026!', 10);
  const operatorPasswordHash = await bcrypt.hash('AeroOps2026!', 10);

  const adminUser = await client.user.upsert({
    where: { email: 'admin@aerosentinel.ops' },
    update: {
      name: 'D. Vance (Duty Ops Lead)',
      role: 'administrator',
      desk: 'Global Dispatch Center',
    },
    create: {
      email: 'admin@aerosentinel.ops',
      name: 'D. Vance (Duty Ops Lead)',
      passwordHash: adminPasswordHash,
      role: 'administrator',
      desk: 'Global Dispatch Center',
    },
  });

  await client.user.upsert({
    where: { email: 'operator@aerosentinel.ops' },
    update: {
      name: 'M. Kowalski (Oceanic Dispatch)',
      role: 'operator',
      desk: 'North Atlantic Sector',
    },
    create: {
      email: 'operator@aerosentinel.ops',
      name: 'M. Kowalski (Oceanic Dispatch)',
      passwordHash: operatorPasswordHash,
      role: 'operator',
      desk: 'North Atlantic Sector',
    },
  });

  // 2. Seed Airports
  for (const airport of datasets.airports) {
    await client.airport.upsert({
      where: { code: airport.code },
      update: {
        iata: airport.iata,
        name: airport.name,
        city: airport.city,
        country: airport.country,
        lat: airport.lat,
        lng: airport.lng,
        timezone: airport.timezone,
        activeRunways: airport.activeRunways,
      },
      create: {
        code: airport.code,
        iata: airport.iata,
        name: airport.name,
        city: airport.city,
        country: airport.country,
        lat: airport.lat,
        lng: airport.lng,
        timezone: airport.timezone,
        activeRunways: airport.activeRunways,
      },
    });
  }

  // 3. Seed Flights (explicitly marked simulated)
  for (const flight of datasets.flights) {
    await client.flight.upsert({
      where: { id: flight.id },
      update: {
        flightNumber: flight.flightNumber,
        airline: flight.airline,
        originCode: flight.origin,
        destinationCode: flight.destination,
        scheduledDeparture: new Date(flight.scheduledDeparture),
        scheduledArrival: new Date(flight.scheduledArrival),
        estimatedDeparture: new Date(flight.estimatedDeparture),
        estimatedArrival: new Date(flight.estimatedArrival),
        status: flight.status,
        delayMinutes: flight.delayMinutes,
        aircraftType: flight.aircraftType,
        gateAssigned: flight.gateAssigned,
        tailNumber: flight.tailNumber,
        route: flight.route as unknown as Prisma.InputJsonValue,
        altitudeFt: flight.altitudeFt ?? null,
        speedKts: flight.speedKts ?? null,
        passengers: flight.passengers ?? null,
        dataOrigin: 'simulated',
      },
      create: {
        id: flight.id,
        flightNumber: flight.flightNumber,
        airline: flight.airline,
        originCode: flight.origin,
        destinationCode: flight.destination,
        scheduledDeparture: new Date(flight.scheduledDeparture),
        scheduledArrival: new Date(flight.scheduledArrival),
        estimatedDeparture: new Date(flight.estimatedDeparture),
        estimatedArrival: new Date(flight.estimatedArrival),
        status: flight.status,
        delayMinutes: flight.delayMinutes,
        aircraftType: flight.aircraftType,
        gateAssigned: flight.gateAssigned,
        tailNumber: flight.tailNumber,
        route: flight.route as unknown as Prisma.InputJsonValue,
        altitudeFt: flight.altitudeFt ?? null,
        speedKts: flight.speedKts ?? null,
        passengers: flight.passengers ?? null,
        dataOrigin: 'simulated',
      },
    });
  }

  // 4. Seed Gates & GateAssignments
  let gateAssignmentsCount = 0;
  for (const gate of datasets.gates) {
    await client.gate.upsert({
      where: { id: gate.id },
      update: {
        code: gate.code,
        airportCode: gate.airport,
        terminal: gate.terminal,
        status: gate.status,
        assignedFlightId: gate.assignedFlightId,
        capacity: toPrismaGateCapacity(gate.capacity),
        hasConflict: gate.hasConflict,
        conflictReason: gate.conflictReason ?? null,
        history: gate.history as unknown as Prisma.InputJsonValue,
      },
      create: {
        id: gate.id,
        code: gate.code,
        airportCode: gate.airport,
        terminal: gate.terminal,
        status: gate.status,
        assignedFlightId: gate.assignedFlightId,
        capacity: toPrismaGateCapacity(gate.capacity),
        hasConflict: gate.hasConflict,
        conflictReason: gate.conflictReason ?? null,
        history: gate.history as unknown as Prisma.InputJsonValue,
      },
    });

    for (const slot of gate.schedule) {
      const assignmentId = deterministicGateAssignmentId(gate.id, slot.flightId);
      await client.gateAssignment.upsert({
        where: { id: assignmentId },
        update: {
          gateId: gate.id,
          flightId: slot.flightId,
          flightNumber: slot.flightNumber,
          scheduledStart: new Date(slot.start),
          scheduledEnd: new Date(slot.end),
          estimatedStart: new Date(slot.estimatedStart ?? slot.start),
          estimatedEnd: new Date(slot.estimatedEnd ?? slot.end),
          isConflict: Boolean(slot.isConflict),
          proposalStatus: 'CONFIRMED',
        },
        create: {
          id: assignmentId,
          gateId: gate.id,
          flightId: slot.flightId,
          flightNumber: slot.flightNumber,
          scheduledStart: new Date(slot.start),
          scheduledEnd: new Date(slot.end),
          estimatedStart: new Date(slot.estimatedStart ?? slot.start),
          estimatedEnd: new Date(slot.estimatedEnd ?? slot.end),
          isConflict: Boolean(slot.isConflict),
          proposalStatus: 'CONFIRMED',
        },
      });
      gateAssignmentsCount += 1;
    }
  }

  // 5. Seed WeatherObservations (marked simulated baseline)
  for (const wx of datasets.weather) {
    await client.weatherObservation.upsert({
      where: { id: wx.id },
      update: {
        type: wx.type,
        airportCode: wx.airport,
        location: wx.location,
        lat: wx.coords[0],
        lng: wx.coords[1],
        cellRadiusKm: wx.cellRadiusKm,
        conditions: wx.conditions,
        temperature: wx.temperature,
        windSpeedKts: wx.wind.speedKts,
        windGustKts: wx.wind.gustKts ?? null,
        windDirectionDeg: wx.wind.directionDeg,
        windCardinal: wx.wind.cardinal,
        visibilityKm: wx.visibilityKm,
        precipitationMmHr: wx.precipitationMmHr,
        ceilingFt: wx.ceilingFt,
        advisoryLevel: wx.advisoryLevel,
        startTime: new Date(wx.start),
        endTime: new Date(wx.end),
        affectedFlightIds: wx.affectedFlightIds,
        linkedRiskIds: wx.linkedRiskIds,
        summary: wx.summary,
        dataOrigin: 'simulated',
      },
      create: {
        id: wx.id,
        type: wx.type,
        airportCode: wx.airport,
        location: wx.location,
        lat: wx.coords[0],
        lng: wx.coords[1],
        cellRadiusKm: wx.cellRadiusKm,
        conditions: wx.conditions,
        temperature: wx.temperature,
        windSpeedKts: wx.wind.speedKts,
        windGustKts: wx.wind.gustKts ?? null,
        windDirectionDeg: wx.wind.directionDeg,
        windCardinal: wx.wind.cardinal,
        visibilityKm: wx.visibilityKm,
        precipitationMmHr: wx.precipitationMmHr,
        ceilingFt: wx.ceilingFt,
        advisoryLevel: wx.advisoryLevel,
        startTime: new Date(wx.start),
        endTime: new Date(wx.end),
        affectedFlightIds: wx.affectedFlightIds,
        linkedRiskIds: wx.linkedRiskIds,
        summary: wx.summary,
        dataOrigin: 'simulated',
      },
    });
  }

  // 6. Seed OperationalEvents & EventCorrelations
  for (const node of datasets.correlation.nodes) {
    await client.operationalEvent.upsert({
      where: { id: node.id },
      update: {
        nodeType: node.nodeType,
        label: node.label,
        subtitle: node.subtitle,
        airportCode: node.airport,
        severity: node.severity,
        linkedEntityId: node.linkedEntityId,
        posX: node.position.x,
        posY: node.position.y,
        metrics: node.metrics as unknown as Prisma.InputJsonValue,
      },
      create: {
        id: node.id,
        nodeType: node.nodeType,
        label: node.label,
        subtitle: node.subtitle,
        airportCode: node.airport,
        severity: node.severity,
        linkedEntityId: node.linkedEntityId,
        posX: node.position.x,
        posY: node.position.y,
        metrics: node.metrics as unknown as Prisma.InputJsonValue,
      },
    });
  }

  for (const edge of datasets.correlation.edges) {
    await client.eventCorrelation.upsert({
      where: { id: edge.id },
      update: {
        sourceEventId: edge.source,
        targetEventId: edge.target,
        relationType: edge.relationType,
        strength: edge.strength,
        label: edge.label,
      },
      create: {
        id: edge.id,
        sourceEventId: edge.source,
        targetEventId: edge.target,
        relationType: edge.relationType,
        strength: edge.strength,
        label: edge.label,
      },
    });
  }

  // 7. Seed RiskAlerts & AlertAcknowledgements
  let acknowledgementsCount = 0;
  for (const risk of datasets.risks) {
    const alertCode = RISK_TO_PRIMARY_ALERT_CODE[risk.id] ?? null;

    await client.riskAlert.upsert({
      where: { id: risk.id },
      update: {
        alertCode,
        recordType: risk.type,
        title: risk.title,
        category: risk.category,
        airportCode: risk.airport,
        severity: risk.severity,
        impact: risk.impact,
        probability: risk.probability,
        score: risk.score,
        detectedSignals: risk.detectedSignals as unknown as Prisma.InputJsonValue,
        relatedFlightIds: risk.relatedFlightIds,
        relatedGateIds: risk.relatedGateIds,
        predictedOccurrence: new Date(risk.predictedOccurrence),
        description: risk.description,
        consequences: risk.consequences,
        suggestedActions: risk.suggestedActions,
        status: risk.status,
        acknowledgedBy: risk.acknowledgedBy ?? null,
        acknowledgedAt: risk.acknowledgedAt ? new Date(risk.acknowledgedAt) : null,
        isSimulated: true,
      },
      create: {
        id: risk.id,
        alertCode,
        recordType: risk.type,
        title: risk.title,
        category: risk.category,
        airportCode: risk.airport,
        severity: risk.severity,
        impact: risk.impact,
        probability: risk.probability,
        score: risk.score,
        detectedSignals: risk.detectedSignals as unknown as Prisma.InputJsonValue,
        relatedFlightIds: risk.relatedFlightIds,
        relatedGateIds: risk.relatedGateIds,
        predictedOccurrence: new Date(risk.predictedOccurrence),
        description: risk.description,
        consequences: risk.consequences,
        suggestedActions: risk.suggestedActions,
        status: risk.status,
        acknowledgedBy: risk.acknowledgedBy ?? null,
        acknowledgedAt: risk.acknowledgedAt ? new Date(risk.acknowledgedAt) : null,
        isSimulated: true,
      },
    });

    for (const entry of risk.auditTrail) {
      const ackId = deterministicAuditId(risk.id, entry.id);
      const matchedUserId = entry.actor === adminUser.name ? adminUser.id : null;

      await client.alertAcknowledgement.upsert({
        where: { id: ackId },
        update: {
          riskAlertId: risk.id,
          userId: matchedUserId,
          actorName: entry.actor,
          action: entry.action,
          note: entry.note,
          createdAt: new Date(entry.timestamp),
        },
        create: {
          id: ackId,
          riskAlertId: risk.id,
          userId: matchedUserId,
          actorName: entry.actor,
          action: entry.action,
          note: entry.note,
          createdAt: new Date(entry.timestamp),
        },
      });
      acknowledgementsCount += 1;
    }
  }

  // Ensure standalone notification NOTIF-02 (shares RSK-001 with NOTIF-01) is also persisted
  let extraAlertRecords = 0;
  const notif02 = datasets.notifications.find((n) => n.id === 'NOTIF-02');
  if (notif02) {
    await client.riskAlert.upsert({
      where: { id: 'ALT-NOTIF-02' },
      update: {
        alertCode: 'NOTIF-02',
        recordType: 'alert',
        title: notif02.title,
        category: 'weather',
        airportCode: notif02.airport,
        severity: notif02.severity,
        impact: 'high',
        probability: 88,
        score: 89,
        detectedSignals: [] as Prisma.InputJsonValue,
        relatedFlightIds: ['FLT-1001', 'FLT-1004', 'FLT-1006'],
        relatedGateIds: ['GATE-BLR-A04'],
        predictedOccurrence: new Date(notif02.createdAt),
        description: notif02.message,
        consequences: ['Arrival holding & ground stop exposure on Runway 04L/22R'],
        suggestedActions: ['Review RSK-001 convective squall mitigation options'],
        status: notif02.acknowledgedAt ? 'acknowledged' : 'open',
        acknowledgedBy: notif02.acknowledgedBy,
        acknowledgedAt: notif02.acknowledgedAt ? new Date(notif02.acknowledgedAt) : null,
        isSimulated: true,
      },
      create: {
        id: 'ALT-NOTIF-02',
        alertCode: 'NOTIF-02',
        recordType: 'alert',
        title: notif02.title,
        category: 'weather',
        airportCode: notif02.airport,
        severity: notif02.severity,
        impact: 'high',
        probability: 88,
        score: 89,
        detectedSignals: [] as Prisma.InputJsonValue,
        relatedFlightIds: ['FLT-1001', 'FLT-1004', 'FLT-1006'],
        relatedGateIds: ['GATE-BLR-A04'],
        predictedOccurrence: new Date(notif02.createdAt),
        description: notif02.message,
        consequences: ['Arrival holding & ground stop exposure on Runway 04L/22R'],
        suggestedActions: ['Review RSK-001 convective squall mitigation options'],
        status: notif02.acknowledgedAt ? 'acknowledged' : 'open',
        acknowledgedBy: notif02.acknowledgedBy,
        acknowledgedAt: notif02.acknowledgedAt ? new Date(notif02.acknowledgedAt) : null,
        isSimulated: true,
      },
    });
    extraAlertRecords += 1;
  }

  // 8. Seed baseline DisruptionImpact snapshots
  const disruptionSeeds = [
    {
    id: 'IMP-VOBL-01',
    triggerEventId: 'N-DISP-VOBL',
    affectedFlightIds: ['FLT-1001', 'FLT-1006', 'FLT-1029'],
    affectedGateIds: ['GATE-BLR-A04'],
    estimatedDelayMinutes: 115,
    impactSeverity: 'critical' as RiskSeverity,
  },
  ];

  for (const impact of disruptionSeeds) {
    await client.disruptionImpact.upsert({
      where: { id: impact.id },
      update: {
        triggerEventId: impact.triggerEventId,
        affectedFlightIds: impact.affectedFlightIds,
        affectedGateIds: impact.affectedGateIds,
        estimatedDelayMinutes: impact.estimatedDelayMinutes,
        impactSeverity: impact.impactSeverity,
        isPredicted: true,
        isSimulated: true,
      },
      create: {
        id: impact.id,
        triggerEventId: impact.triggerEventId,
        affectedFlightIds: impact.affectedFlightIds,
        affectedGateIds: impact.affectedGateIds,
        estimatedDelayMinutes: impact.estimatedDelayMinutes,
        impactSeverity: impact.impactSeverity,
        isPredicted: true,
        isSimulated: true,
      },
    });
  }

  // 9. Seed baseline rule predictions with no training provenance
  const predictionSeeds = [
    {
      id: 'PRED-SEED-01',
      flightId: 'FLT-1001',
      riskAlertId: 'RSK-001',
      predictionType: 'delay_risk',
      predictedLabel: 'critical',
      probability: 0.88,
      predictedValue: 40,
      featuresUsed: {
        windGustKts: 44,
        precipitationMmHr: 24.5,
        visibilityKm: 3.2,
        turnaroundBufferMin: -28,
      } as Prisma.InputJsonValue,
      modelName: 'aerosentinel-baseline-heuristic',
      modelVersion: '1.0.0-seed',
      source: 'rule-fallback',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
    },
    {
      id: 'PRED-SEED-02',
      flightId: 'FLT-1007',
      riskAlertId: 'RSK-003',
      predictionType: 'delay_risk',
      predictedLabel: 'high',
      probability: 0.83,
      predictedValue: 38,
      featuresUsed: {
        temperatureC: -2,
        deicingQueueMin: 24,
        turnaroundBufferMin: -22,
      } as Prisma.InputJsonValue,
      modelName: 'aerosentinel-baseline-heuristic',
      modelVersion: '1.0.0-seed',
      source: 'rule-fallback',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
    },
    {
      id: 'PRED-SEED-03',
      flightId: 'FLT-1013',
      riskAlertId: 'RSK-004',
      predictionType: 'delay_risk',
      predictedLabel: 'critical',
      probability: 0.85,
      predictedValue: 45,
      featuresUsed: {
        visibilityKm: 0.45,
        ceilingFt: 200,
        heavyStandOverlap: true,
      } as Prisma.InputJsonValue,
      modelName: 'aerosentinel-baseline-heuristic',
      modelVersion: '1.0.0-seed',
      source: 'rule-fallback',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
    },
  ];

  for (const pred of predictionSeeds) {
    await client.predictionRecord.upsert({
      where: { id: pred.id },
      update: pred,
      create: pred,
    });
  }

  return {
    users: 2,
    airports: datasets.airports.length,
    flights: datasets.flights.length,
    gates: datasets.gates.length,
    gateAssignments: gateAssignmentsCount,
    weatherObservations: datasets.weather.length,
    operationalEvents: datasets.correlation.nodes.length,
    eventCorrelations: datasets.correlation.edges.length,
    riskAlerts: datasets.risks.length + extraAlertRecords,
    acknowledgements: acknowledgementsCount,
    disruptionImpacts: disruptionSeeds.length,
    predictionRecords: predictionSeeds.length,
  };
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  const prismaClient = new PrismaClient();
  seedDatabase(prismaClient)
    .then((summary) => {
      console.log('AeroSentinel PostgreSQL seed completed:', JSON.stringify(summary, null, 2));
    })
    .catch((err) => {
      console.error('AeroSentinel PostgreSQL seed failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prismaClient.$disconnect();
    });
}

