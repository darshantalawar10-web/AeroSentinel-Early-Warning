import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import type { ListRisksQuery } from './risks.schema.js';

export async function findRisks(query: ListRisksQuery) {
  const where: Prisma.RiskAlertWhereInput = {
    recordType: { in: ['risk', 'event'] },
  };

  if (query.airport && query.airport !== 'ALL') {
    where.airportCode = query.airport;
  }
  if (query.category) {
    where.category = query.category;
  }
  if (query.severity) {
    where.severity = query.severity;
  }
  if (query.status) {
    where.status = query.status;
  }
  if (query.minProbability !== undefined) {
    where.probability = { gte: query.minProbability };
  }

  return prisma.riskAlert.findMany({
    where,
    include: {
      acknowledgements: {
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: [{ score: 'desc' }, { predictedOccurrence: 'asc' }],
  });
}

export async function findRiskById(id: string) {
  return prisma.riskAlert.findFirst({
    where: {
      id,
      recordType: { in: ['risk', 'event'] },
    },
    include: {
      acknowledgements: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });
}

export async function acknowledgeRiskInDb(params: {
  riskId: string;
  userId?: string;
  operatorName: string;
  note?: string;
  resolve: boolean;
}) {
  const { riskId, userId, operatorName, note, resolve } = params;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.riskAlert.findFirst({
      where: {
        id: riskId,
        recordType: { in: ['risk', 'event'] },
      },
    });

    if (!existing) {
      throw new AppError(404, 'RISK_NOT_FOUND', `Risk "${riskId}" was not found.`);
    }

    const now = new Date();
    const nextStatus = resolve ? 'resolved' : 'acknowledged';
    const action = resolve ? 'resolved' : 'acknowledged';
    const auditNote =
      note?.trim() ||
      (resolve
        ? 'Marked resolved in Risk Intelligence workbench.'
        : 'Acknowledged by operations desk.');

    const updated = await tx.riskAlert.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        acknowledgedBy: operatorName,
        acknowledgedAt: now,
        acknowledgements: {
          create: {
            userId: userId ?? null,
            actorName: operatorName,
            action,
            note: auditNote,
            createdAt: now,
          },
        },
      },
      include: {
        acknowledgements: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    // Keep linked secondary alert (ALT-NOTIF-02 -> RSK-001) synchronized if still open
    if (existing.id === 'RSK-001') {
      await tx.riskAlert.updateMany({
        where: {
          id: 'ALT-NOTIF-02',
          acknowledgedAt: null,
        },
        data: {
          status: nextStatus,
          acknowledgedBy: operatorName,
          acknowledgedAt: now,
        },
      });
    }

    return updated;
  });
}

export async function getAirportRiskEvaluationInputs(airportCode: string) {
  const [airport, weather, gates, flights, openSignals] = await Promise.all([
    prisma.airport.findUnique({ where: { code: airportCode } }),
    prisma.weatherObservation.findFirst({
      where: { airportCode },
      orderBy: { fetchedAt: 'desc' },
    }),
    prisma.gate.findMany({
      where: { airportCode },
      include: { assignments: true },
    }),
    prisma.flight.findMany({
      where: {
        OR: [{ originCode: airportCode }, { destinationCode: airportCode }],
      },
    }),
    prisma.riskAlert.count({
      where: {
        airportCode,
        category: { in: ['crew', 'technical'] },
        status: 'open',
      },
    }),
  ]);

  return { airport, weather, gates, flights, openSignals };
}
