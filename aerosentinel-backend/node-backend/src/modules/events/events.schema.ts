import { z } from 'zod';

export const listEventsQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  eventType: z.enum(['weather', 'flight', 'gate', 'risk', 'disruption']).optional(),
});

export const correlationGraphQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  windowMinutes: z.coerce.number().int().min(15).max(1440).default(240),
});

export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
export type CorrelationGraphQuery = z.infer<typeof correlationGraphQuerySchema>;
