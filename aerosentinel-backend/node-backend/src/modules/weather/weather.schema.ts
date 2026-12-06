import { z } from 'zod';

export const weatherCurrentQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  live: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const weatherForecastQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .min(3)
    .max(4)
    .transform((v) => v.toUpperCase()),
  hours: z.coerce.number().int().min(1).max(72).default(24),
});

export const weatherRisksQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
});

export type WeatherCurrentQuery = z.infer<typeof weatherCurrentQuerySchema>;
export type WeatherForecastQuery = z.infer<typeof weatherForecastQuerySchema>;
export type WeatherRisksQuery = z.infer<typeof weatherRisksQuerySchema>;
