import { z } from 'zod';

export const listRisksQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  category: z.enum(['weather', 'technical', 'crew', 'airspace']).optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  status: z.enum(['open', 'acknowledged', 'resolved']).optional(),
  minProbability: z.coerce.number().int().min(0).max(100).optional(),
});

export const riskIdParamsSchema = z.object({
  id: z.string().trim().min(2).max(64),
});

export const acknowledgeRiskBodySchema = z.object({
  id: z.string().trim().min(2).optional(),
  operator: z.string().trim().min(2).max(120).optional(),
  note: z.string().trim().max(500).optional(),
  resolve: z.boolean().optional().default(false),
});

export const evaluateRiskBodySchema = z.object({
  airport: z
    .string()
    .trim()
    .min(3)
    .max(4)
    .transform((v) => v.toUpperCase()),
  useLiveWeather: z.boolean().optional().default(false),
  weatherAdvisoryLevel: z.enum(['normal', 'advisory', 'warning', 'severe']).optional(),
  windGustKts: z.number().min(0).max(150).optional(),
  visibilityKm: z.number().min(0).max(50).optional(),
  gateConflictCount: z.number().int().min(0).max(50).optional(),
  gateOverlapMinutes: z.number().int().min(0).max(300).optional(),
  crewOrTechnicalSignals: z.number().int().min(0).max(20).optional(),
});

export type ListRisksQuery = z.infer<typeof listRisksQuerySchema>;
export type AcknowledgeRiskBody = z.infer<typeof acknowledgeRiskBodySchema>;
export type EvaluateRiskBody = z.infer<typeof evaluateRiskBodySchema>;
