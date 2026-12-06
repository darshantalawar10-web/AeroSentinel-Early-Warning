import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryRawMock = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    $queryRaw: queryRawMock,
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: async () => {
    try {
      await queryRawMock();
      return { connected: true, latencyMs: 2 };
    } catch (err) {
      return {
        connected: false,
        latencyMs: 4,
        error: err instanceof Error ? err.message : 'DB unreachable',
      };
    }
  },
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

describe('Stage 4 Express + Prisma Health Check', () => {
  const app = createApp();

  beforeEach(() => {
    queryRawMock.mockReset();
  });

  it('GET /api/health returns 200 ok when PostgreSQL responds', async () => {
    queryRawMock.mockResolvedValueOnce([{ '?column?': 1 }]);

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('aerosentinel-node-backend');
    expect(res.body.database).toBe('connected');
    expect(typeof res.body.databaseLatencyMs).toBe('number');
  });

  it('GET /api/health returns 503 degraded when PostgreSQL is unreachable', async () => {
    queryRawMock.mockRejectedValueOnce(new Error('ECONNREFUSED 127.0.0.1:5432'));

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
    expect(res.body.database).toBe('disconnected');
    expect(res.body.databaseError).toContain('ECONNREFUSED');
  });

  it('GET /api/ai/health requires JWT authentication now that Stage 8 is implemented', async () => {
    const res = await request(app).get('/api/ai/health');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /unknown returns 404 JSON error', async () => {
    const res = await request(app).get('/unknown-route');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
