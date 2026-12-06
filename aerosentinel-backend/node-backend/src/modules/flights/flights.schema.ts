import { z } from 'zod';

export const listFlightsQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  status: z.enum(['scheduled', 'enroute', 'landed', 'delayed', 'diverted']).optional(),
  airline: z.string().trim().min(1).optional(),
  minDelay: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  includeLive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const flightIdParamsSchema = z.object({
  id: z.string().trim().min(2).max(32),
});

export type ListFlightsQuery = z.infer<typeof listFlightsQuerySchema>;
