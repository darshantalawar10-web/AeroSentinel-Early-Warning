import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8000),
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5432/aerosentinel?schema=public'),
  JWT_SECRET: z
    .string()
    .min(16)
    .default('dev-only-aerosentinel-jwt-secret-change-in-prod'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  ALLOW_PUBLIC_REGISTER: z
    .string()
    .transform((v) => v === 'true')
    .default('true'),
  ML_SERVICE_URL: z.string().url().default('http://localhost:8001'),
  ML_TIMEOUT_MS: z.coerce.number().int().positive().default(2500),
  WEATHER_CACHE_TTL_SEC: z.coerce.number().int().positive().default(300),
  OPENSKY_BASE_URL: z.string().url().default('https://opensky-network.org/api'),
  OPENSKY_LAMIN: z.coerce.number().min(-90).max(90).default(6.5),
  OPENSKY_LOMIN: z.coerce.number().min(-180).max(180).default(68),
  OPENSKY_LAMAX: z.coerce.number().min(-90).max(90).default(37.5),
  OPENSKY_LOMAX: z.coerce.number().min(-180).max(180).default(97.5),
  OPEN_METEO_BASE_URL: z.string().url().default('https://api.open-meteo.com/v1'),
}).superRefine((config, context) => {
  if (config.OPENSKY_LAMIN >= config.OPENSKY_LAMAX) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['OPENSKY_LAMAX'],
      message: 'OPENSKY_LAMAX must be greater than OPENSKY_LAMIN.',
    });
  }
  if (config.OPENSKY_LOMIN >= config.OPENSKY_LOMAX) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['OPENSKY_LOMAX'],
      message: 'OPENSKY_LOMAX must be greater than OPENSKY_LOMIN.',
    });
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export function getAllowedFrontendOrigins(frontendUrls: string, nodeEnv: string): string[] {
  const origins = new Set(
    frontendUrls
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  );

  if (nodeEnv !== 'production') {
    for (const origin of [...origins]) {
      const match = /^(http:\/\/)(localhost|127\.0\.0\.1)(:\d+)?$/.exec(origin);
      if (!match) continue;

      const host = match[2] === 'localhost' ? '127.0.0.1' : 'localhost';
      origins.add(`${match[1]}${host}${match[3] ?? ''}`);
    }
  }

  return [...origins];
}

export const allowedFrontendOrigins = getAllowedFrontendOrigins(
  env.FRONTEND_URL,
  env.NODE_ENV
);
