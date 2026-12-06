import { z } from 'zod';

export const listGatesQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  status: z.enum(['occupied', 'free', 'turnaround', 'conflict']).optional(),
});

export const gateConflictsQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
});

export const gateIdParamsSchema = z.object({
  id: z.string().trim().min(2).max(64),
});

export const reassignGateBodySchema = z.object({
  gateId: z.string().trim().min(2).optional(),
  flightId: z.string().trim().min(2),
  targetGateId: z.string().trim().min(2),
  operator: z.string().trim().min(2).max(120).optional(),
  reason: z.string().trim().min(3).max(500),
});

export type ListGatesQuery = z.infer<typeof listGatesQuerySchema>;
export type ReassignGateBody = z.infer<typeof reassignGateBodySchema>;
