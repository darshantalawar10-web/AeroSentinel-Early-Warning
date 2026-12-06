import type { Prisma, RiskSeverity } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export async function loadCorrelationContext(airport?: string) {
  const nodeWhere: Prisma.OperationalEventWhereInput =
    airport && airport !== 'ALL' ? { airportCode: airport } : {};

  const [nodes, edges, risks, flights, gates, savedImpacts] = await Promise.all([
    prisma.operationalEvent.findMany({
      where: nodeWhere,
      orderBy: [{ airportCode: 'asc' }, { posY: 'asc' }, { posX: 'asc' }],
    }),
    prisma.eventCorrelation.findMany({
      orderBy: { id: 'asc' },
    }),
    prisma.riskAlert.findMany({
      where: { recordType: { in: ['risk', 'event'] } },
      select: {
        id: true,
        relatedFlightIds: true,
        relatedGateIds: true,
        suggestedActions: true,
      },
    }),
    prisma.flight.findMany({
      orderBy: { scheduledDeparture: 'asc' },
    }),
    prisma.gate.findMany({
      include: { assignments: { orderBy: { scheduledStart: 'asc' } } },
      orderBy: [{ airportCode: 'asc' }, { code: 'asc' }],
    }),
    prisma.disruptionImpact.findMany({
      orderBy: { computedAt: 'desc' },
    }),
  ]);

  return { nodes, edges, risks, flights, gates, savedImpacts };
}

export async function findTriggerEventByIdOrEntity(idOrLinkedEntity: string) {
  return prisma.operationalEvent.findFirst({
    where: {
      OR: [{ id: idOrLinkedEntity }, { linkedEntityId: idOrLinkedEntity }],
    },
  });
}

export async function upsertDisruptionImpactSnapshot(params: {
  triggerEventId: string;
  affectedFlightIds: string[];
  affectedGateIds: string[];
  estimatedDelayMinutes: number;
  impactSeverity: RiskSeverity;
}) {
  const deterministicId = `IMP-${params.triggerEventId}`;
  return prisma.disruptionImpact.upsert({
    where: { id: deterministicId },
    update: {
      triggerEventId: params.triggerEventId,
      affectedFlightIds: params.affectedFlightIds,
      affectedGateIds: params.affectedGateIds,
      estimatedDelayMinutes: params.estimatedDelayMinutes,
      impactSeverity: params.impactSeverity,
      isPredicted: true,
      isSimulated: true,
      computedAt: new Date(),
    },
    create: {
      id: deterministicId,
      triggerEventId: params.triggerEventId,
      affectedFlightIds: params.affectedFlightIds,
      affectedGateIds: params.affectedGateIds,
      estimatedDelayMinutes: params.estimatedDelayMinutes,
      impactSeverity: params.impactSeverity,
      isPredicted: true,
      isSimulated: true,
    },
  });
}
