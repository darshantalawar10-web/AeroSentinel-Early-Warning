import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import type { CorrelationGraphQuery, ListEventsQuery } from './events.schema.js';

export async function findOperationalEvents(query: ListEventsQuery) {
  const where: Prisma.OperationalEventWhereInput = {};

  if (query.airport && query.airport !== 'ALL') {
    where.airportCode = query.airport;
  }
  if (query.eventType) {
    where.nodeType = query.eventType;
  }

  return prisma.operationalEvent.findMany({
    where,
    orderBy: [{ airportCode: 'asc' }, { id: 'asc' }],
  });
}

export async function findCorrelationGraph(query: CorrelationGraphQuery) {
  const nodeWhere: Prisma.OperationalEventWhereInput = {};
  if (query.airport && query.airport !== 'ALL') {
    nodeWhere.airportCode = query.airport;
  }

  const nodes = await prisma.operationalEvent.findMany({
    where: nodeWhere,
    orderBy: [{ posY: 'asc' }, { posX: 'asc' }],
  });

  const nodeIds = nodes.map((n) => n.id);
  if (nodeIds.length === 0) {
    return { nodes: [], edges: [] };
  }

  const edges = await prisma.eventCorrelation.findMany({
    where: {
      sourceEventId: { in: nodeIds },
      targetEventId: { in: nodeIds },
      windowMinutes: { lte: query.windowMinutes },
    },
    orderBy: { id: 'asc' },
  });

  return { nodes, edges };
}
