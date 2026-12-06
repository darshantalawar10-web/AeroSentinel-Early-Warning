import { z } from 'zod';

const optionalAirportCode = z
  .string()
  .trim()
  .min(3)
  .max(4)
  .transform((v) => v.toUpperCase())
  .optional();

const optionalUnitAndContextFields = {
  origin: optionalAirportCode,
  destination: optionalAirportCode,
  airline: z.string().trim().min(1).max(80).optional(),
  weatherDesc: z.string().trim().min(1).max(120).optional(),
  weatherCode: z.coerce.number().int().min(0).max(99).optional(),

  // Unit-aware live fields (matching ml-service normalization layer)
  visibility: z.coerce.number().min(0).optional(),
  visibilityUnit: z.enum(['km', 'm', 'sm']).optional(),
  windSpeed: z.coerce.number().min(0).optional(),
  windSpeedUnit: z.enum(['kmh', 'ms', 'kts', 'kt', 'mph']).optional(),
  distance: z.coerce.number().min(0).optional(),
  distanceUnit: z.enum(['km', 'm', 'nm']).optional(),
  pressure: z.coerce.number().min(0).optional(),
  pressureUnit: z.enum(['hpa', 'pa', 'inhg']).optional(),
  precipitation: z.coerce.number().min(0).optional(),
  precipUnit: z.enum(['mm', 'in']).optional(),
  liveDepartureDelayMinutes: z.coerce.number().int().min(0).max(1440).optional(),

  // Live-available pre-flight & weather numeric fields
  distanceKm: z.coerce.number().min(0).optional(),
  precipMm: z.coerce.number().min(0).optional(),
  humidityPct: z.coerce.number().min(0).max(100).optional(),
  pressureHpa: z.coerce.number().min(0).optional(),
  cloudCoverPct: z.coerce.number().min(0).max(100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  dayOfWeek: z.coerce.number().int().min(0).max(6).optional(),
  isWeekend: z.coerce.number().int().min(0).max(1).optional(),
  arrHour: z.coerce.number().int().min(0).max(23).optional(),
  scheduledDurationMin: z.coerce.number().int().min(15).max(1500).optional(),
  originDailyFlights: z.coerce.number().int().min(1).max(1000).optional(),
  routeFrequency: z.coerce.number().int().min(1).max(10000).optional(),
};

export const predictDelayBodySchema = z.object({
  flightId: z.string().trim().min(2).max(64).optional(),
  airport: z
    .string()
    .trim()
    .min(3)
    .max(4)
    .transform((v) => v.toUpperCase()),
  weatherSeverity: z.enum(['normal', 'advisory', 'warning', 'severe']).default('normal'),
  windSpeedKts: z.coerce.number().min(0).default(12),
  visibilityKm: z.coerce.number().min(0).default(10),
  scheduledDepartureHour: z.coerce.number().int().min(0).max(23).default(12),
  gateOverlapMinutes: z.coerce.number().int().min(0).max(240).default(0),
  ...optionalUnitAndContextFields,
});

export const predictRiskBodySchema = z.object({
  riskAlertId: z.string().trim().min(2).max(64).optional(),
  airport: z
    .string()
    .trim()
    .min(3)
    .max(4)
    .transform((v) => v.toUpperCase()),
  category: z.enum(['weather', 'technical', 'crew', 'airspace']).default('weather'),
  weatherScore: z.coerce.number().min(0).max(100).default(25),
  gateOverlapMinutes: z.coerce.number().int().min(0).max(240).default(0),
  holdingFlights: z.coerce.number().int().min(0).max(50).default(0),
  ...optionalUnitAndContextFields,
  windSpeedKmh: z.coerce.number().min(0).optional(),
  visibilityKm: z.coerce.number().min(0).optional(),
  depHour: z.coerce.number().int().min(0).max(23).optional(),
});

export type PredictDelayBody = z.infer<typeof predictDelayBodySchema>;
export type PredictRiskBody = z.infer<typeof predictRiskBodySchema>;
