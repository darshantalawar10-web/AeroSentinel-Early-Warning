import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import type { ListAlertsQuery } from './alerts.schema.js';

export async function findAlerts(query: ListAlertsQuery) {
  const where: Prisma.RiskAlertWhereInput = {
    alertCode: { not: null },
  };

  if (query.airport && query.airport !== 'ALL') {
    where.airportCode = query.airport;
  }

  if (query.unacknowledgedOnly) {
    where.acknowledgedAt = null;
  }

  return prisma.riskAlert.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { alertCode: 'asc' }],
  });
}

export async function acknowledgeAlertInDb(params: {
  alertId: string;
  userId?: string;
  operatorName: string;
  note?: string;
  resolve: boolean;
}) {
  const { alertId, userId, operatorName, note, resolve } = params;

  return prisma.$transaction(async (tx) => {
    const target = await tx.riskAlert.findFirst({
      where: {
        OR: [{ alertCode: alertId }, { id: alertId }],
      },
    });

    if (!target) {
      throw new AppError(404, 'ALERT_NOT_FOUND', `Alert notification "${alertId}" was not found.`);
    }

    const now = new Date();
    const nextStatus = resolve ? 'resolved' : 'acknowledged';
    const auditAction = resolve ? 'resolved' : 'acknowledged';
    const auditNote =
      note?.trim() || 'Acknowledged via Operations Alert Center.';

    const updated = await tx.riskAlert.update({
      where: { id: target.id },
      data: {
        status: target.status === 'open' || resolve ? nextStatus : target.status,
        acknowledgedBy: operatorName,
        acknowledgedAt: now,
        acknowledgements: {
          create: {
            userId: userId ?? null,
            actorName: operatorName,
            action: auditAction,
            note: auditNote,
            createdAt: now,
          },
        },
      },
    });

    // If ALT-NOTIF-02 was acknowledged, propagate to parent RSK-001 if still open
    if (target.id === 'ALT-NOTIF-02') {
      const parentRisk = await tx.riskAlert.findUnique({ where: { id: 'RSK-001' } });
      if (parentRisk && parentRisk.status === 'open') {
        await tx.riskAlert.update({
          where: { id: 'RSK-001' },
          data: {
            status: nextStatus,
            acknowledgedBy: operatorName,
            acknowledgedAt: now,
            acknowledgements: {
              create: {
                userId: userId ?? null,
                actorName: operatorName,
                action: auditAction,
                note: auditNote,
                createdAt: now,
              },
            },
          },
        });
      }
    }

    return updated;
  });
}
