import type { GateCapacity } from '@prisma/client';

export type FrontendGateCapacity = 'Narrowbody' | 'Widebody' | 'Heavy / A380';

export function toPrismaGateCapacity(raw: string): GateCapacity {
  switch (raw.trim()) {
    case 'Narrowbody':
      return 'Narrowbody';
    case 'Widebody':
      return 'Widebody';
    case 'Heavy / A380':
    case 'Heavy_A380':
      return 'Heavy_A380';
    default:
      throw new Error(`Unsupported gate capacity value: "${raw}"`);
  }
}

export function fromPrismaGateCapacity(capacity: GateCapacity): FrontendGateCapacity {
  switch (capacity) {
    case 'Narrowbody':
      return 'Narrowbody';
    case 'Widebody':
      return 'Widebody';
    case 'Heavy_A380':
      return 'Heavy / A380';
  }
}

/**
 * Deterministic 1-to-1 mapping from seeded frontend risk IDs to primary notification codes
 * so RiskAlert.alertCode remains unique while matching src/data/notifications.json.
 */
export const RISK_TO_PRIMARY_ALERT_CODE: Record<string, string> = {
  'RSK-001': 'NOTIF-01',
  'RSK-002': 'NOTIF-05',
  'RSK-003': 'NOTIF-04',
  'RSK-004': 'NOTIF-03',
  'RSK-005': 'NOTIF-06',
  'RSK-009': 'NOTIF-08',
  'RSK-011': 'NOTIF-07',
};

export function deterministicGateAssignmentId(gateId: string, flightId: string): string {
  return `${gateId}__${flightId}`;
}

export function deterministicAuditId(riskId: string, auditId: string): string {
  return `${riskId}__${auditId}`;
}
