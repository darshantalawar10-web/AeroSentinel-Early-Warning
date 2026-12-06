import type { Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import { Server, type Socket } from 'socket.io';
import { allowedFrontendOrigins, env } from '../config/env.js';
import type { AuthenticatedUser } from '../types/express.js';
import { logger } from '../utils/logger.js';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from './socket.types.js';

export type AeroSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

let ioInstance: AeroSocketServer | null = null;

interface JwtHandshakeClaims extends AuthenticatedUser {
  sub?: string;
}

export function airportRoomName(airportCode: string): string {
  const normalized = airportCode.trim().toUpperCase() || 'ALL';
  return `airport:${normalized}`;
}

export function initSocketServer(httpServer: HttpServer): AeroSocketServer {
  if (ioInstance) {
    return ioInstance;
  }

  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  >(httpServer, {
    cors: {
      origin: allowedFrontendOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // JWT Handshake Middleware
  io.use((socket, next) => {
    const authToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : undefined;
    const headerAuth =
      typeof socket.handshake.headers.authorization === 'string' &&
      socket.handshake.headers.authorization.startsWith('Bearer ')
        ? socket.handshake.headers.authorization.slice('Bearer '.length).trim()
        : undefined;

    const token = authToken || headerAuth;
    if (!token) {
      next(new Error('UNAUTHORIZED: Missing Socket.IO JWT token.'));
      return;
    }

    try {
      const claims = jwt.verify(token, env.JWT_SECRET) as JwtHandshakeClaims;
      const userId = claims.id ?? claims.sub ?? '';
      if (!userId || !claims.email || !claims.role) {
        next(new Error('UNAUTHORIZED: Invalid token claims.'));
        return;
      }
      socket.data.user = {
        id: userId,
        email: claims.email,
        name: claims.name,
        role: claims.role,
        desk: claims.desk,
      };
      socket.data.subscribedAirport = 'ALL';
      next();
    } catch {
      next(new Error('UNAUTHORIZED: Invalid or expired JWT token.'));
    }
  });

  io.on(
    'connection',
    (
      socket: Socket<
        ClientToServerEvents,
        ServerToClientEvents,
        InterServerEvents,
        SocketData
      >
    ) => {
      void socket.join('airport:ALL');

      if (env.NODE_ENV !== 'test') {
        logger.info('Socket.IO client connected', {
          socketId: socket.id,
          user: socket.data.user.email,
          role: socket.data.user.role,
        });
      }

      socket.on('room:subscribe', (payload, ack) => {
        const targetCode = (payload?.airport || 'ALL').trim().toUpperCase();
        const targetRoom = airportRoomName(targetCode);

        // Leave prior airport rooms before joining requested room
        for (const room of socket.rooms) {
          if (room.startsWith('airport:') && room !== targetRoom) {
            void socket.leave(room);
          }
        }

        void socket.join(targetRoom);
        socket.data.subscribedAirport = targetCode;

        if (typeof ack === 'function') {
          ack({ ok: true, room: targetRoom });
        }
      });

      socket.on('room:unsubscribe', (payload, ack) => {
        const targetRoom = airportRoomName(payload?.airport || 'ALL');
        void socket.leave(targetRoom);
        if (typeof ack === 'function') {
          ack({ ok: true, room: targetRoom });
        }
      });
    }
  );

  ioInstance = io;
  return io;
}

export function getSocketServer(): AeroSocketServer | null {
  return ioInstance;
}

export function emitToAirportRooms<E extends keyof ServerToClientEvents>(
  airportCode: string | undefined,
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
): void {
  if (!ioInstance) {
    return;
  }

  const normalized = (airportCode || 'ALL').trim().toUpperCase();
  if (normalized === 'ALL') {
    ioInstance.to('airport:ALL').emit(event, ...args);
    return;
  }

  ioInstance.to([airportRoomName(normalized), 'airport:ALL']).emit(event, ...args);
}

export async function closeSocketServer(): Promise<void> {
  if (!ioInstance) {
    return;
  }
  const serverToClose = ioInstance;
  ioInstance = null;
  await new Promise<void>((resolve) => {
    serverToClose.close(() => resolve());
  });
}
