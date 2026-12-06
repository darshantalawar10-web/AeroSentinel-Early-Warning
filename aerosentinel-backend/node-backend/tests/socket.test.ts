import http from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';
import {
  closeSocketServer,
  emitToAirportRooms,
  initSocketServer,
} from '../src/sockets/socket.server.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../src/sockets/socket.types.js';

const mockTransaction = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    $transaction: mockTransaction,
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

type TypedClientSocket = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

function waitForConnectError(url: string, token?: string): Promise<Error> {
  return new Promise((resolve, reject) => {
    const client = createClient(url, {
      transports: ['websocket'],
      reconnection: false,
      ...(token ? { auth: { token } } : {}),
    });
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('Expected connect_error but timed out'));
    }, 4000);

    client.on('connect', () => {
      clearTimeout(timer);
      client.disconnect();
      reject(new Error('Expected connection rejection but connected'));
    });

    client.on('connect_error', (err) => {
      clearTimeout(timer);
      client.disconnect();
      resolve(err);
    });
  });
}

function connectClient(url: string, token: string): Promise<TypedClientSocket> {
  return new Promise((resolve, reject) => {
    const client: TypedClientSocket = createClient(url, {
      transports: ['websocket'],
      reconnection: false,
      auth: { token },
    });
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 4000);

    client.on('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.on('connect_error', (err) => {
      clearTimeout(timer);
      client.disconnect();
      reject(err);
    });
  });
}

describe('Stage 9 Socket.IO Real-Time Architecture', () => {
  const app = createApp();
  let httpServer: http.Server;
  let serverUrl = '';

  const token = signAccessToken({
    id: 'usr-ops-1',
    email: 'operator@aerosentinel.ops',
    name: 'M. Holloway (Ops Coordinator)',
    role: 'operator',
    desk: 'KJFK Terminal Desk',
  });

  beforeAll(async () => {
    httpServer = http.createServer(app);
    initSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const address = httpServer.address() as AddressInfo;
    serverUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await closeSocketServer();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  });

  beforeEach(() => {
    mockTransaction.mockReset();
  });

  it('rejects unauthenticated and invalid JWT Socket.IO connections', async () => {
    const missingErr = await waitForConnectError(serverUrl);
    expect(missingErr.message).toContain('UNAUTHORIZED');

    const badErr = await waitForConnectError(serverUrl, 'invalid.jwt.token');
    expect(badErr.message).toContain('UNAUTHORIZED');
  });

  it('supports JWT connection, room:subscribe isolation, and airport-scoped broadcasts', async () => {
    const jfkClient = await connectClient(serverUrl, token);
    const lhrClient = await connectClient(serverUrl, token);
    const allClient = await connectClient(serverUrl, token);

    try {
      const subJfk = await new Promise<{ ok: boolean; room: string }>((resolve) => {
        jfkClient.emit('room:subscribe', { airport: 'kjfk' }, (ack) => resolve(ack));
      });
      const subLhr = await new Promise<{ ok: boolean; room: string }>((resolve) => {
        lhrClient.emit('room:subscribe', { airport: 'EGLL' }, (ack) => resolve(ack));
      });

      expect(subJfk).toEqual({ ok: true, room: 'airport:KJFK' });
      expect(subLhr).toEqual({ ok: true, room: 'airport:EGLL' });

      const lhrReceived: unknown[] = [];
      lhrClient.on('risk:new-alert', (payload) => lhrReceived.push(payload));

      const jfkAlertPromise = new Promise<Parameters<ServerToClientEvents['risk:new-alert']>[0]>(
        (resolve) => {
          jfkClient.once('risk:new-alert', (payload) => resolve(payload));
        }
      );
      const allAlertPromise = new Promise<Parameters<ServerToClientEvents['risk:new-alert']>[0]>(
        (resolve) => {
          allClient.once('risk:new-alert', (payload) => resolve(payload));
        }
      );

      emitToAirportRooms('KJFK', 'risk:new-alert', {
        alert: {
          id: 'NOTIF-TEST-01',
          title: 'KJFK Crosswind Gust Alert',
          message: 'Simulated gust exceeded 38 kts.',
          severity: 'high',
          airport: 'KJFK',
          linkedRiskId: 'RSK-001',
          createdAt: '2026-11-30T10:30:00.000Z',
          acknowledgedBy: null,
          acknowledgedAt: null,
        },
      });

      const [jfkPayload, allPayload] = await Promise.all([jfkAlertPromise, allAlertPromise]);
      expect(jfkPayload.alert.id).toBe('NOTIF-TEST-01');
      expect(allPayload.alert.airport).toBe('KJFK');

      // Give event loop a brief tick to verify EGLL subscriber never received KJFK broadcast
      await new Promise((r) => setTimeout(r, 75));
      expect(lhrReceived).toHaveLength(0);
    } finally {
      jfkClient.disconnect();
      lhrClient.disconnect();
      allClient.disconnect();
    }
  });

  it('delivers gate:status-updated and disruption:propagated events with canonical schema', async () => {
    const client = await connectClient(serverUrl, token);

    try {
      await new Promise<void>((resolve) => {
        client.emit('room:subscribe', { airport: 'KJFK' }, () => resolve());
      });

      const gatePromise = new Promise<Parameters<ServerToClientEvents['gate:status-updated']>[0]>(
        (resolve) => {
          client.once('gate:status-updated', (payload) => resolve(payload));
        }
      );
      const impactPromise = new Promise<
        Parameters<ServerToClientEvents['disruption:propagated']>[0]
      >((resolve) => {
        client.once('disruption:propagated', (payload) => resolve(payload));
      });

      emitToAirportRooms('KJFK', 'gate:status-updated', {
        gate: {
          id: 'GATE-JFK-A08',
          code: 'A08',
          airport: 'KJFK',
          status: 'occupied',
          hasConflict: false,
          assignedFlightId: 'FLT-1006',
        },
      });

      emitToAirportRooms('KJFK', 'disruption:propagated', {
        triggerId: 'N-WX-JFK',
        affectedFlightIds: ['FLT-1001', 'FLT-1006'],
        affectedGateIds: ['GATE-JFK-A04'],
        totalDelayMinutes: 75,
        predicted: true,
        simulated: true,
      });

      const [gatePayload, impactPayload] = await Promise.all([gatePromise, impactPromise]);
      expect(gatePayload.gate.code).toBe('A08');
      expect(gatePayload.gate.hasConflict).toBe(false);
      expect(impactPayload.triggerId).toBe('N-WX-JFK');
      expect(impactPayload.predicted).toBe(true);
      expect(impactPayload.simulated).toBe(true);
    } finally {
      client.disconnect();
    }
  });

  it('emits risk:acknowledged and risk:updated over Socket.IO when POST /api/risks/:id/acknowledge succeeds', async () => {
    const client = await connectClient(serverUrl, token);

    try {
      await new Promise<void>((resolve) => {
        client.emit('room:subscribe', { airport: 'KJFK' }, () => resolve());
      });

      const sampleUpdatedRisk = {
        id: 'RSK-001',
        alertCode: 'NOTIF-01',
        recordType: 'risk',
        title: 'KJFK Convective Squall Arrival Delay & Gate A04 Overrun',
        category: 'weather',
        airportCode: 'KJFK',
        severity: 'critical',
        impact: 'high',
        probability: 88,
        score: 91,
        detectedSignals: [],
        relatedFlightIds: ['FLT-1001'],
        relatedGateIds: ['GATE-JFK-A04'],
        predictedOccurrence: new Date('2026-11-30T10:55:00Z'),
        description: 'SIMULATED ASSESSMENT',
        consequences: [],
        suggestedActions: [],
        status: 'acknowledged',
        acknowledgedBy: 'M. Holloway (Ops Coordinator)',
        acknowledgedAt: new Date('2026-11-30T10:32:00Z'),
        isSimulated: true,
        createdAt: new Date('2026-11-30T09:35:00Z'),
        updatedAt: new Date('2026-11-30T10:32:00Z'),
        acknowledgements: [
          {
            id: 'AUD-901',
            riskAlertId: 'RSK-001',
            actorName: 'M. Holloway (Ops Coordinator)',
            action: 'acknowledged',
            note: 'Coordinating A08 swap',
            createdAt: new Date('2026-11-30T10:32:00Z'),
          },
        ],
      };

      mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          riskAlert: {
            findFirst: vi.fn().mockResolvedValueOnce({ ...sampleUpdatedRisk, status: 'open' }),
            update: vi.fn().mockResolvedValueOnce(sampleUpdatedRisk),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return cb(tx);
      });

      const ackEventPromise = new Promise<Parameters<ServerToClientEvents['risk:acknowledged']>[0]>(
        (resolve) => {
          client.once('risk:acknowledged', (payload) => resolve(payload));
        }
      );
      const updatedEventPromise = new Promise<Parameters<ServerToClientEvents['risk:updated']>[0]>(
        (resolve) => {
          client.once('risk:updated', (payload) => resolve(payload));
        }
      );

      const res = await request(app)
        .post('/api/risks/RSK-001/acknowledge')
        .set('Authorization', `Bearer ${token}`)
        .send({ note: 'Coordinating A08 swap' });

      expect(res.status).toBe(200);

      const [ackPayload, updatedPayload] = await Promise.all([
        ackEventPromise,
        updatedEventPromise,
      ]);

      expect(ackPayload.id).toBe('RSK-001');
      expect(ackPayload.status).toBe('acknowledged');
      expect(ackPayload.auditEntry?.note).toBe('Coordinating A08 swap');
      expect(updatedPayload.risk.id).toBe('RSK-001');
      expect(updatedPayload.risk.status).toBe('acknowledged');
    } finally {
      client.disconnect();
    }
  });

  it('delivers weather:warning, flight:delay-predicted, event:correlated and handles room:unsubscribe', async () => {
    const client = await connectClient(serverUrl, token);

    try {
      await new Promise<void>((resolve) => {
        client.emit('room:subscribe', { airport: 'KORD' }, () => resolve());
      });

      const wxPromise = new Promise<Parameters<ServerToClientEvents['weather:warning']>[0]>(
        (resolve) => client.once('weather:warning', resolve)
      );
      const delayPromise = new Promise<
        Parameters<ServerToClientEvents['flight:delay-predicted']>[0]
      >((resolve) => client.once('flight:delay-predicted', resolve));
      const corrPromise = new Promise<Parameters<ServerToClientEvents['event:correlated']>[0]>(
        (resolve) => client.once('event:correlated', resolve)
      );

      emitToAirportRooms('KORD', 'weather:warning', {
        observation: {
          id: 'WX-ORD-01',
          airport: 'KORD',
          advisoryLevel: 'warning',
          conditions: 'Freezing Mist & Gusts',
        },
        source: 'simulated',
      });
      emitToAirportRooms('KORD', 'flight:delay-predicted', {
        flightId: 'FLT-2004',
        flightNumber: 'AS-412',
        delayMinutes: 28,
        probability: 0.79,
        modelMetadata: {
          name: 'delay-rf-v1',
          version: '1.0.0-synthetic',
          source: 'ml',
          syntheticTraining: true,
          trainingProvenance: 'synthetic',
          disclaimer: 'Synthetic training baseline.',
        },
      });
      emitToAirportRooms('KORD', 'event:correlated', {
        airport: 'KORD',
        edge: {
          id: 'E-ORD-01',
          source: 'N-WX-ORD',
          target: 'N-FLT-2004',
          relationType: 'delays',
          strength: 0.86,
        },
      });

      const [wx, delay, corr] = await Promise.all([wxPromise, delayPromise, corrPromise]);
      expect(wx.observation.airport).toBe('KORD');
      expect(delay.modelMetadata.source).toBe('ml');
      expect(delay.modelMetadata.syntheticTraining).toBe(true);
      expect(corr.edge.relationType).toBe('delays');

      const unsubAck = await new Promise<{ ok: boolean; room: string }>((resolve) => {
        client.emit('room:unsubscribe', { airport: 'KORD' }, (ack) => resolve(ack));
      });
      expect(unsubAck).toEqual({ ok: true, room: 'airport:KORD' });
    } finally {
      client.disconnect();
    }
  });
});
