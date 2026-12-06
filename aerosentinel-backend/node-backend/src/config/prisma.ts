import { PrismaClient } from '@prisma/client';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

declare global {
  // eslint-disable-next-line no-var
  var __aerosentinelPrisma: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  globalThis.__aerosentinelPrisma ??
  new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (env.NODE_ENV !== 'production') {
  globalThis.__aerosentinelPrisma = prisma;
}

export interface DatabaseHealthResult {
  connected: boolean;
  latencyMs: number;
  error?: string;
}

export async function checkDatabaseConnection(
  client: Pick<PrismaClient, '$queryRaw'> = prisma
): Promise<DatabaseHealthResult> {
  const startedAt = Date.now();
  try {
    await client.$queryRaw`SELECT 1`;
    return {
      connected: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown database connectivity error';
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      error: message,
    };
  }
}

export async function disconnectPrisma(): Promise<void> {
  try {
    await prisma.$disconnect();
    logger.info('Prisma client disconnected');
  } catch (err) {
    logger.warn('Failed to disconnect Prisma client cleanly', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
