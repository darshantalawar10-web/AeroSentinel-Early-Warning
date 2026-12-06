import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { disconnectPrisma } from './config/prisma.js';
import {
  startEarlyWarningScheduler,
  stopEarlyWarningScheduler,
} from './modules/earlyWarning/earlyWarning.service.js';
import { closeSocketServer, initSocketServer } from './sockets/socket.server.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);

initSocketServer(server);

server.listen(env.PORT, () => {
  logger.info('AeroSentinel Node.js backend + Socket.IO listening', {
    port: env.PORT,
    env: env.NODE_ENV,
    frontendUrl: env.FRONTEND_URL,
  });
  if (env.NODE_ENV !== 'test') {
    startEarlyWarningScheduler();
  }
});

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down HTTP + Socket.IO server`);
  stopEarlyWarningScheduler();
  await closeSocketServer();
  server.close(async () => {
    await disconnectPrisma();
    process.exit(0);
  });
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
