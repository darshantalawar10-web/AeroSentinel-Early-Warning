import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';
import { analyzeGateOverlaps } from '../src/modules/gates/gates.conflict.js';

const mockGateFindMany = vi.fn();
const mockGateFindUnique = vi.fn();
const mockTransaction = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    gate: {
      findMany: mockGateFindMany,
      findUnique: mockGateFindUnique,
    },
    $transaction: mockTransaction,
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

const jfkA04 = {
  id: 'GATE-JFK-A04',
  code: 'A04',
  airportCode: 'KJFK',
  terminal: 'Terminal 4',
  status: 'conflict',
  assignedFlightId: 'FLT-1001',
  capacity: 'Widebody',
  hasConflict: true,
  conflictReason: 'Arrival overrun of AS-104 overlaps AS-208 prep by 28 min.',
  history: [],
  assignments: [
    {
      id: 'GATE-JFK-A04__FLT-1001',
      gateId: 'GATE-JFK-A04',
      flightId: 'FLT-1001',
      flightNumber: 'AS-104',
      scheduledStart: new Date('2026-11-30T10:15:00Z'),
      scheduledEnd: new Date('2026-11-30T11:45:00Z'),
      estimatedStart: new Date('2026-11-30T10:55:00Z'),
      estimatedEnd: new Date('2026-11-30T12:25:00Z'),
      isConflict: true,
      proposalStatus: 'CONFIRMED',
    },
    {
      id: 'GATE-JFK-A04__FLT-1006',
      gateId: 'GATE-JFK-A04',
      flightId: 'FLT-1006',
      flightNumber: 'AS-208',
      scheduledStart: new Date('2026-11-30T11:55:00Z'),
      scheduledEnd: new Date('2026-11-30T13:30:00Z'),
      estimatedStart: new Date('2026-11-30T11:57:00Z'),
      estimatedEnd: new Date('2026-11-30T13:45:00Z'),
      isConflict: true,
      proposalStatus: 'CONFIRMED',
    },
  ],
};

const jfkA08 = {
  id: 'GATE-JFK-A08',
  code: 'A08',
  airportCode: 'KJFK',
  terminal: 'Terminal 4',
  status: 'free',
  assignedFlightId: null,
  capacity: 'Widebody',
  hasConflict: false,
  conflictReason: null,
  history: [],
  assignments: [
    {
      id: 'GATE-JFK-A08__FLT-1024',
      gateId: 'GATE-JFK-A08',
      flightId: 'FLT-1024',
      flightNumber: 'AS-512',
      scheduledStart: new Date('2026-11-30T14:15:00Z'),
      scheduledEnd: new Date('2026-11-30T15:50:00Z'),
      estimatedStart: new Date('2026-11-30T14:15:00Z'),
      estimatedEnd: new Date('2026-11-30T15:50:00Z'),
      isConflict: false,
      proposalStatus: 'CONFIRMED',
    },
  ],
};

describe('Stage 5 Gates & Advisory Reassignment', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-op',
    email: 'operator@aerosentinel.ops',
    name: 'D. Vance (Duty Ops Lead)',
    role: 'operator',
    desk: 'Dispatch',
  });

  beforeEach(() => {
    mockGateFindMany.mockReset();
    mockGateFindUnique.mockReset();
    mockTransaction.mockReset();
  });

  it('analyzeGateOverlaps detects 28m turnaround overlap accurately', () => {
    const analysis = analyzeGateOverlaps(jfkA04.assignments);
    expect(analysis.conflictingAssignmentIds.size).toBe(2);
    expect(analysis.overlapMinutes).toBe(28);
    expect(analysis.conflictingFlightNumbers).toEqual(['AS-104', 'AS-208']);
  });

  it('GET /api/gates/conflicts returns advisory-only recommendations', async () => {
    mockGateFindMany.mockResolvedValueOnce([jfkA04, jfkA08]);

    const res = await request(app)
      .get('/api/gates/conflicts?airport=KJFK')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.conflicts).toHaveLength(1);
    expect(res.body.recommendations[0].gateId).toBe('GATE-JFK-A04');
    expect(res.body.recommendations[0].suggestedTargetGateId).toBe('GATE-JFK-A08');
    expect(res.body.recommendations[0].advisoryOnly).toBe(true);
  });

  it('POST /api/gates/:id/reassign rejects same-gate reassignment with 400', async () => {
    const res = await request(app)
      .post('/api/gates/GATE-JFK-A04/reassign')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gateId: 'GATE-JFK-A04',
        flightId: 'FLT-1006',
        targetGateId: 'GATE-JFK-A04',
        reason: 'Invalid same gate move',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SAME_GATE_REASSIGNMENT');
  });

  it('POST /api/gates/:id/reassign proposes advisory reassignment cleanly via transaction', async () => {
    mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        gate: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce(jfkA04)
            .mockResolvedValueOnce(jfkA08),
          update: vi
            .fn()
            .mockResolvedValueOnce({
              ...jfkA04,
              status: 'occupied',
              hasConflict: false,
              conflictReason: null,
              assignments: [jfkA04.assignments[0]],
            })
            .mockResolvedValueOnce({
              ...jfkA08,
              status: 'occupied',
              assignedFlightId: 'FLT-1006',
              assignments: [
                { ...jfkA04.assignments[1], gateId: 'GATE-JFK-A08', isConflict: false, proposalStatus: 'PROPOSED_ADVISORY' },
                ...jfkA08.assignments,
              ],
            }),
        },
        gateAssignment: { update: vi.fn().mockResolvedValue({}) },
        flight: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        riskAlert: { create: vi.fn().mockResolvedValue({}) },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/gates/GATE-JFK-A04/reassign')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gateId: 'GATE-JFK-A04',
        flightId: 'FLT-1006',
        targetGateId: 'GATE-JFK-A08',
        reason: 'Resolve 28m inbound arrival overlap',
      });

    expect(res.status).toBe(200);
    expect(res.body.advisoryStatus).toBe('PROPOSED_BY_OPERATOR');
    expect(res.body.sourceGate.hasConflict).toBe(false);
    expect(res.body.targetGate.assignedFlightId).toBe('FLT-1006');
  });

  it('POST /api/gates/:id/reassign returns 409 when target gate has schedule overlap', async () => {
    mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => {
      const overlappingTarget = {
        ...jfkA08,
        assignments: [
          {
            ...jfkA04.assignments[1],
            id: 'EXISTING-CONFLICT',
            gateId: 'GATE-JFK-A08',
          },
        ],
      };
      const tx = {
        gate: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce(jfkA04)
            .mockResolvedValueOnce(overlappingTarget),
        },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/gates/GATE-JFK-A04/reassign')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gateId: 'GATE-JFK-A04',
        flightId: 'FLT-1006',
        targetGateId: 'GATE-JFK-A08',
        reason: 'Test overlap conflict',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('GATE_SCHEDULE_CONFLICT');
  });
});
