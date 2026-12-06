import { z } from 'zod';

export const dashboardQuerySchema = z.object({
  airport: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format')
    .optional(),
  window: z.enum(['6h', '24h', '7d']).default('24h'),
});

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
