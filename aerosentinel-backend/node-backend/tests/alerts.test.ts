import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';

const mockRiskFindMany = vi.fn();
const mockTransaction = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    riskAlert: {
      findMany: mockRiskFindMany,
    },
    $transaction: mockTransaction,
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

const sampleAlertRow = {
  id: 'ALT-NOTIF-02',
  alertCode: 'NOTIF-02',
  recordType: 'alert',
  title: 'Severe Thunderstorm Advisory (KJFK)',
  category: 'weather',
  airportCode: 'KJFK',
  severity: 'critical',
  impact: 'high',
  probability: 88,
  score: 89,
  detectedSignals: [],
  relatedFlightIds: ['FLT-1001'],
  relatedGateIds: ['GATE-JFK-A04'],
  predictedOccurrence: new Date('2026-11-30T09:35:00Z'),
  description: 'Convective squall line 18 nm SW of KJFK; gusts to 44 kts.',
  consequences: [],
  suggestedActions: [],
  status: 'open',
  acknowledgedBy: null,
  acknowledgedAt: null,
  isSimulated: true,
  createdAt: new Date('2026-11-30T09:35:00Z'),
  updatedAt: new Date('2026-11-30T09:35:00Z'),
};

describe('Stage 6 Operational Alerts & Acknowledgements', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-op',
    email: 'operator@aerosentinel.ops',
    name: 'M. Kowalski',
    role: 'operator',
    desk: 'Oceanic Dispatch',
  });

  beforeEach(() => {
    mockRiskFindMany.mockReset();
    mockTransaction.mockReset();
  });

  it('GET /api/alerts returns AlertNotification[] mapped with alertCode and linkedRiskId', async () => {
    mockRiskFindMany.mockResolvedValueOnce([sampleAlertRow]);

    const res = await request(app)
      .get('/api/alerts?airport=KJFK&unacknowledgedOnly=true')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe('NOTIF-02');
    expect(res.body[0].linkedRiskId).toBe('RSK-001');
    expect(res.body[0].acknowledgedAt).toBeNull();
  });

  it('POST /api/alerts/:id/acknowledge acknowledges alert and propagates to linked RSK-001', async () => {
    const parentUpdate = vi.fn().mockResolvedValueOnce({});
    mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        riskAlert: {
          findFirst: vi.fn().mockResolvedValueOnce(sampleAlertRow),
          update: vi
            .fn()
            .mockResolvedValueOnce({
              ...sampleAlertRow,
              status: 'acknowledged',
              acknowledgedBy: 'M. Kowalski',
              acknowledgedAt: new Date('2026-11-30T10:20:00Z'),
            })
            .mockImplementationOnce(parentUpdate),
          findUnique: vi.fn().mockResolvedValueOnce({ id: 'RSK-001', status: 'open' }),
        },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/alerts/NOTIF-02/acknowledge')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: 'NOTIF-02',
        note: 'Escalated to TRACON coordinator.',
      });

    expect(res.status).toBe(200);
    expect(res.body.id).toBe('NOTIF-02');
    expect(res.body.acknowledgedBy).toBe('M. Kowalski');
    expect(parentUpdate).toHaveBeenCalledTimes(1);
  });

  it('POST /api/alerts/:id/acknowledge returns 404 for unknown alert ID', async () => {
    mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        riskAlert: {
          findFirst: vi.fn().mockResolvedValueOnce(null),
        },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/alerts/NOTIF-999/acknowledge')
      .set('Authorization', `Bearer ${token}`)
      .send({ id: 'NOTIF-999' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ALERT_NOT_FOUND');
  });
});
