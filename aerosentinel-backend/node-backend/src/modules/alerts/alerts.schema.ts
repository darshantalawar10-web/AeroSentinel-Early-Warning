import { z } from 'zod';

export const listAlertsQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  unacknowledgedOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const alertIdParamsSchema = z.object({
  id: z.string().trim().min(2).max(64),
});

export const acknowledgeAlertBodySchema = z.object({
  id: z.string().trim().min(2).optional(),
  operator: z.string().trim().min(2).max(120).optional(),
  note: z.string().trim().max(500).optional(),
  resolve: z.boolean().optional().default(false),
});

export type ListAlertsQuery = z.infer<typeof listAlertsQuerySchema>;
export type AcknowledgeAlertBody = z.infer<typeof acknowledgeAlertBodySchema>;
