import type { GateStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { analyzeGateOverlaps, hasWindowOverlap } from './gates.conflict.js';
import type { ListGatesQuery } from './gates.schema.js';

export async function findGates(query: ListGatesQuery) {
  const where: Prisma.GateWhereInput = {};

  if (query.airport && query.airport !== 'ALL') {
    where.airportCode = query.airport;
  }

  if (query.status) {
    where.status = query.status;
  }

  return prisma.gate.findMany({
    where,
    include: {
      assignments: {
        orderBy: { scheduledStart: 'asc' },
      },
    },
    orderBy: [{ airportCode: 'asc' }, { code: 'asc' }],
  });
}

export async function findGateById(id: string) {
  return prisma.gate.findUnique({
    where: { id },
    include: {
      assignments: {
        orderBy: { scheduledStart: 'asc' },
      },
    },
  });
}

export async function executeAdvisoryGateReassignment(params: {
  sourceGateId: string;
  targetGateId: string;
  flightId: string;
  operatorName: string;
  reason: string;
}) {
  const { sourceGateId, targetGateId, flightId, operatorName, reason } = params;

  return prisma.$transaction(async (tx) => {
    const [sourceGate, targetGate] = await Promise.all([
      tx.gate.findUnique({
        where: { id: sourceGateId },
        include: { assignments: { orderBy: { scheduledStart: 'asc' } } },
      }),
      tx.gate.findUnique({
        where: { id: targetGateId },
        include: { assignments: { orderBy: { scheduledStart: 'asc' } } },
      }),
    ]);

    if (!sourceGate) {
      throw new AppError(404, 'GATE_NOT_FOUND', `Source gate "${sourceGateId}" not found.`);
    }
    if (!targetGate) {
      throw new AppError(404, 'GATE_NOT_FOUND', `Target gate "${targetGateId}" not found.`);
    }
    if (sourceGate.airportCode !== targetGate.airportCode) {
      throw new AppError(
        400,
        'CROSS_AIRPORT_REASSIGNMENT',
        `Cannot reassign flight across airports (${sourceGate.airportCode} -> ${targetGate.airportCode}).`
      );
    }

    const movingSlot = sourceGate.assignments.find((slot) => slot.flightId === flightId);
    if (!movingSlot) {
      throw new AppError(
        404,
        'FLIGHT_NOT_ON_GATE',
        `Flight "${flightId}" is not scheduled on gate ${sourceGate.code}.`
      );
    }

    if (hasWindowOverlap(movingSlot, targetGate.assignments)) {
      throw new AppError(
        409,
        'GATE_SCHEDULE_CONFLICT',
        `Target gate ${targetGate.code} already has an overlapping schedule window.`
      );
    }

    // Move assignment record as an operator advisory proposal
    await tx.gateAssignment.update({
      where: { id: movingSlot.id },
      data: {
        gateId: targetGate.id,
        isConflict: false,
        proposalStatus: 'PROPOSED_ADVISORY',
        proposedBy: operatorName,
        reason,
      },
    });

    const remainingSourceSlots = sourceGate.assignments.filter((s) => s.id !== movingSlot.id);
    const sourceOverlap = analyzeGateOverlaps(remainingSourceSlots);

    for (const slot of remainingSourceSlots) {
      const stillConflicting = sourceOverlap.conflictingAssignmentIds.has(slot.id);
      if (slot.isConflict !== stillConflicting) {
        await tx.gateAssignment.update({
          where: { id: slot.id },
          data: { isConflict: stillConflicting },
        });
      }
    }

    const nowIso = new Date().toISOString();
    const nextSourceAssignedFlightId =
      sourceGate.assignedFlightId === flightId
        ? remainingSourceSlots[0]?.flightId ?? null
        : sourceGate.assignedFlightId;

    const sourceHasConflict = sourceOverlap.conflictingAssignmentIds.size > 0;
    const nextSourceStatus: GateStatus = sourceHasConflict
      ? 'conflict'
      : nextSourceAssignedFlightId
        ? 'occupied'
        : 'free';

    const sourceHistory = Array.isArray(sourceGate.history)
      ? [...(sourceGate.history as Record<string, unknown>[])]
      : [];
    sourceHistory.unshift({
      timestamp: nowIso,
      flightNumber: movingSlot.flightNumber,
      action: `Advisory reassignment proposed -> Gate ${targetGate.code}: ${reason}`,
      operator: operatorName,
    });

    const targetHistory = Array.isArray(targetGate.history)
      ? [...(targetGate.history as Record<string, unknown>[])]
      : [];
    targetHistory.unshift({
      timestamp: nowIso,
      flightNumber: movingSlot.flightNumber,
      action: `Advisory arrival slot proposed from Gate ${sourceGate.code}: ${reason}`,
      operator: operatorName,
    });

    const updatedTargetSlots = [...targetGate.assignments, movingSlot];
    const targetOverlap = analyzeGateOverlaps(updatedTargetSlots);
    const targetHasConflict = targetOverlap.conflictingAssignmentIds.size > 0;
    const nextTargetAssignedFlightId = targetGate.assignedFlightId ?? movingSlot.flightId;
    const nextTargetStatus: GateStatus = targetHasConflict ? 'conflict' : 'occupied';

    const [updatedSource, updatedTarget] = await Promise.all([
      tx.gate.update({
        where: { id: sourceGate.id },
        data: {
          assignedFlightId: nextSourceAssignedFlightId,
          status: nextSourceStatus,
          hasConflict: sourceHasConflict,
          conflictReason: sourceOverlap.conflictReason,
          history: sourceHistory as Prisma.InputJsonValue,
        },
        include: { assignments: { orderBy: { scheduledStart: 'asc' } } },
      }),
      tx.gate.update({
        where: { id: targetGate.id },
        data: {
          assignedFlightId: nextTargetAssignedFlightId,
          status: nextTargetStatus,
          hasConflict: targetHasConflict,
          conflictReason: targetOverlap.conflictReason,
          history: targetHistory as Prisma.InputJsonValue,
        },
        include: { assignments: { orderBy: { scheduledStart: 'asc' } } },
      }),
      tx.flight.updateMany({
        where: { id: movingSlot.flightId },
        data: { gateAssigned: targetGate.code },
      }),
      tx.riskAlert.create({
        data: {
          id: `ALT-GATE-${Date.now()}`,
          alertCode: `NOTIF-GATE-${Date.now()}`,
          recordType: 'alert',
          title: `Gate Reassignment Proposed (${targetGate.airportCode})`,
          category: 'airspace',
          airportCode: targetGate.airportCode,
          severity: 'low',
          impact: 'low',
          probability: 100,
          score: 20,
          detectedSignals: [] as Prisma.InputJsonValue,
          relatedFlightIds: [movingSlot.flightId],
          relatedGateIds: [sourceGate.id, targetGate.id],
          predictedOccurrence: new Date(),
          description: `ADVISORY PROPOSAL: ${movingSlot.flightNumber} proposed from Gate ${sourceGate.code} to Gate ${targetGate.code} by ${operatorName}. Reason: ${reason}`,
          consequences: [],
          suggestedActions: ['Confirm physical jetbridge & ramp tow crew readiness'],
          status: 'acknowledged',
          acknowledgedBy: operatorName,
          acknowledgedAt: new Date(),
          isSimulated: true,
        },
      }),
    ]);

    return {
      sourceGate: updatedSource,
      targetGate: updatedTarget,
    };
  });
}
