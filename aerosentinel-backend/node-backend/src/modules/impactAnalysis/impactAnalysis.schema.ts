import { z } from 'zod';

export const listImpactTriggersQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
});

export const impactTriggerIdParamsSchema = z.object({
  id: z.string().trim().min(2).max(64),
});

export type ListImpactTriggersQuery = z.infer<typeof listImpactTriggersQuerySchema>;
