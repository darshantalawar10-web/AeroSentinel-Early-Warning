import { Router } from 'express';
import { checkDatabaseConnection } from '../config/prisma.js';

const router = Router();

router.get('/', async (_req, res) => {
  const db = await checkDatabaseConnection();

  const statusCode = db.connected ? 200 : 503;

  res.status(statusCode).json({
    status: db.connected ? 'ok' : 'degraded',
    service: 'aerosentinel-node-backend',
    database: db.connected ? 'connected' : 'disconnected',
    databaseLatencyMs: db.latencyMs,
    ...(db.error ? { databaseError: db.error } : {}),
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

export default router;
