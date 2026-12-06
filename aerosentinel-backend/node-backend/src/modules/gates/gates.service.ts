import { emitToAirportRooms } from '../../sockets/socket.server.js';
import { toGateDto } from '../../utils/dtoMappers.js';
import { AppError } from '../../utils/errors.js';
import { buildConflictRecommendations } from './gates.conflict.js';
import {
  executeAdvisoryGateReassignment,
  findGateById,
  findGates,
} from './gates.repository.js';
import type { ListGatesQuery, ReassignGateBody } from './gates.schema.js';

export async function listGatesService(query: ListGatesQuery) {
  const gates = await findGates(query);
  return gates.map(toGateDto);
}

export async function getGateDetailService(id: string) {
  const gate = await findGateById(id);
  if (!gate) {
    throw new AppError(404, 'GATE_NOT_FOUND', `Gate "${id}" was not found.`);
  }
  return toGateDto(gate);
}

export async function getGateConflictsService(airport?: string) {
  const gates = await findGates({ airport });
  const recommendations = buildConflictRecommendations(gates);
  const conflictGateIds = new Set(recommendations.map((r) => r.gateId));
  const conflicts = gates.filter((g) => conflictGateIds.has(g.id)).map(toGateDto);

  return {
    conflicts,
    recommendations,
  };
}

export async function proposeGateReassignmentService(
  routeGateId: string,
  body: ReassignGateBody,
  authenticatedOperatorName: string
) {
  const sourceGateId = body.gateId ?? routeGateId;

  if (body.gateId && body.gateId !== routeGateId) {
    throw new AppError(
      400,
      'GATE_ID_MISMATCH',
      `Route gateId "${routeGateId}" does not match body gateId "${body.gateId}".`
    );
  }

  if (sourceGateId === body.targetGateId) {
    throw new AppError(
      400,
      'SAME_GATE_REASSIGNMENT',
      'Source gate and target gate must be different.'
    );
  }

  const operatorName = body.operator ?? authenticatedOperatorName;

  const { sourceGate, targetGate } = await executeAdvisoryGateReassignment({
    sourceGateId,
    targetGateId: body.targetGateId,
    flightId: body.flightId,
    operatorName,
    reason: body.reason,
  });

  const sourceDto = toGateDto(sourceGate);
  const targetDto = toGateDto(targetGate);

  emitToAirportRooms(sourceDto.airport, 'gate:status-updated', {
    gate: {
      id: sourceDto.id,
      code: sourceDto.code,
      airport: sourceDto.airport,
      status: sourceDto.status,
      hasConflict: sourceDto.hasConflict,
      assignedFlightId: sourceDto.assignedFlightId,
    },
  });

  emitToAirportRooms(targetDto.airport, 'gate:status-updated', {
    gate: {
      id: targetDto.id,
      code: targetDto.code,
      airport: targetDto.airport,
      status: targetDto.status,
      hasConflict: targetDto.hasConflict,
      assignedFlightId: targetDto.assignedFlightId,
    },
  });

  if (sourceDto.hasConflict) {
    emitToAirportRooms(sourceDto.airport, 'gate:conflict-detected', {
      gate: {
        id: sourceDto.id,
        code: sourceDto.code,
        airport: sourceDto.airport,
        status: sourceDto.status,
        hasConflict: sourceDto.hasConflict,
      },
      conflictReason:
        sourceDto.conflictReason ?? `Gate ${sourceDto.code} retains an overlapping window.`,
    });
  }

  if (targetDto.hasConflict) {
    emitToAirportRooms(targetDto.airport, 'gate:conflict-detected', {
      gate: {
        id: targetDto.id,
        code: targetDto.code,
        airport: targetDto.airport,
        status: targetDto.status,
        hasConflict: targetDto.hasConflict,
      },
      conflictReason:
        targetDto.conflictReason ?? `Proposed move to Gate ${targetDto.code} introduces an overlap.`,
    });
  }

  emitToAirportRooms(targetDto.airport, 'risk:new-alert', {
    alert: {
      id: `NOTIF-GATE-${Date.now()}`,
      title: `Advisory Gate Reassignment Proposed: ${sourceDto.code} → ${targetDto.code}`,
      message: `${operatorName} proposed moving flight ${body.flightId} from ${sourceDto.code} to ${targetDto.code} (advisory only).`,
      severity: targetDto.hasConflict ? 'high' : 'medium',
      airport: targetDto.airport,
      linkedFlightId: body.flightId,
      linkedGateId: targetDto.id,
      createdAt: new Date().toISOString(),
      acknowledgedBy: null,
      acknowledgedAt: null,
    },
  });

  return {
    sourceGate: sourceDto,
    targetGate: targetDto,
    advisoryStatus: 'PROPOSED_BY_OPERATOR' as const,
  };
}
