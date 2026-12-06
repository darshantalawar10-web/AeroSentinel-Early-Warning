import type { Gate, GateAssignment, GateCapacity } from '@prisma/client';

const CAPACITY_RANK: Record<GateCapacity, number> = {
  Narrowbody: 1,
  Widebody: 2,
  Heavy_A380: 3,
};

export interface OverlapAnalysis {
  conflictingAssignmentIds: Set<string>;
  conflictingFlightNumbers: string[];
  overlapMinutes: number;
  conflictReason: string | null;
}

export function analyzeGateOverlaps(
  assignments: Pick<GateAssignment, 'id' | 'flightId' | 'flightNumber' | 'estimatedStart' | 'estimatedEnd'>[],
  turnaroundBufferMinutes = 10
): OverlapAnalysis {
  if (assignments.length < 2) {
    return {
      conflictingAssignmentIds: new Set<string>(),
      conflictingFlightNumbers: [],
      overlapMinutes: 0,
      conflictReason: null,
    };
  }

  const sorted = [...assignments].sort(
    (a, b) => a.estimatedStart.getTime() - b.estimatedStart.getTime()
  );

  const conflictingIds = new Set<string>();
  const conflictingFlights = new Set<string>();
  let maxOverlapMinutes = 0;

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const current = sorted[i];
    const next = sorted[i + 1];
    const bufferMs = turnaroundBufferMinutes * 60 * 1000;
    const diffMs = current.estimatedEnd.getTime() + bufferMs - next.estimatedStart.getTime();

    if (diffMs > 0) {
      conflictingIds.add(current.id);
      conflictingIds.add(next.id);
      conflictingFlights.add(current.flightNumber);
      conflictingFlights.add(next.flightNumber);
      const rawOverlapMin = Math.max(
        1,
        Math.round((current.estimatedEnd.getTime() - next.estimatedStart.getTime()) / 60000)
      );
      maxOverlapMinutes = Math.max(maxOverlapMinutes, rawOverlapMin);
    }
  }

  const flightList = [...conflictingFlights];
  const conflictReason =
    flightList.length >= 2
      ? `Turnaround window overlap (${maxOverlapMinutes}m) between ${flightList.join(' and ')}.`
      : null;

  return {
    conflictingAssignmentIds: conflictingIds,
    conflictingFlightNumbers: flightList,
    overlapMinutes: maxOverlapMinutes,
    conflictReason,
  };
}

export function hasWindowOverlap(
  candidate: Pick<GateAssignment, 'estimatedStart' | 'estimatedEnd'>,
  existing: Pick<GateAssignment, 'id' | 'estimatedStart' | 'estimatedEnd'>[],
  turnaroundBufferMinutes = 10
): boolean {
  const bufferMs = turnaroundBufferMinutes * 60 * 1000;
  const candStart = candidate.estimatedStart.getTime();
  const candEnd = candidate.estimatedEnd.getTime();

  return existing.some((slot) => {
    const slotStart = slot.estimatedStart.getTime();
    const slotEnd = slot.estimatedEnd.getTime();
    return candStart < slotEnd + bufferMs && slotStart < candEnd + bufferMs;
  });
}

export function isCapacityCompatible(
  requiredCapacity: GateCapacity,
  candidateCapacity: GateCapacity
): boolean {
  return CAPACITY_RANK[candidateCapacity] >= CAPACITY_RANK[requiredCapacity];
}

export interface ConflictRecommendation {
  gateId: string;
  gateCode: string;
  airport: string;
  conflictingFlightIds: string[];
  suggestedTargetGateId: string | null;
  suggestedTargetGateCode: string | null;
  reason: string;
  advisoryOnly: true;
}

export function buildConflictRecommendations(
  gates: (Gate & { assignments: GateAssignment[] })[]
): ConflictRecommendation[] {
  const recommendations: ConflictRecommendation[] = [];

  for (const gate of gates) {
    const analysis = analyzeGateOverlaps(gate.assignments);
    if (!gate.hasConflict && analysis.conflictingAssignmentIds.size === 0) {
      continue;
    }

    const conflictingSlots = gate.assignments.filter(
      (a) => a.isConflict || analysis.conflictingAssignmentIds.has(a.id)
    );
    const conflictingFlightIds = conflictingSlots.map((s) => s.flightId);
    const candidateSlot = conflictingSlots[conflictingSlots.length - 1] ?? gate.assignments[0];

    const compatibleFreeGate = gates.find(
      (other) =>
        other.id !== gate.id &&
        other.airportCode === gate.airportCode &&
        !other.hasConflict &&
        isCapacityCompatible(gate.capacity, other.capacity) &&
        (!candidateSlot || !hasWindowOverlap(candidateSlot, other.assignments))
    );

    recommendations.push({
      gateId: gate.id,
      gateCode: gate.code,
      airport: gate.airportCode,
      conflictingFlightIds,
      suggestedTargetGateId: compatibleFreeGate?.id ?? null,
      suggestedTargetGateCode: compatibleFreeGate?.code ?? null,
      reason:
        gate.conflictReason ??
        analysis.conflictReason ??
        'Gate turnaround window compression requires operator review.',
      advisoryOnly: true,
    });
  }

  return recommendations;
}
