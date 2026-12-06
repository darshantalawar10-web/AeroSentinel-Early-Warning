import { z } from 'zod';

const scenarioPresetEnum = z.enum([
  'normal_operations',
  'developing_fog',
  'heavy_rain_low_vis',
  'strong_winds',
  'combined_weather_disruption',
]);

export const evaluateEarlyWarningBodySchema = z.object({
  mode: z.enum(['demo', 'live']).default('demo'),
  airport: z
    .string()
    .trim()
    .min(3)
    .max(4)
    .transform((v) => v.toUpperCase())
    .optional(),
});

export const simulationControlBodySchema = z.object({
  action: z.enum(['start', 'pause', 'resume', 'reset', 'replay', 'select', 'step']),
  scenarioId: scenarioPresetEnum.optional(),
  speedMultiplier: z.coerce.number().min(1).max(10).optional(),
  predictionWindowMin: z.coerce.number().int().min(30).max(720).optional(),
  evaluationIntervalSec: z.coerce.number().int().min(3).max(300).optional(),
});

export const responseActionBodySchema = z.object({
  alertKey: z.string().trim().min(2).max(120),
  action: z.enum([
    'acknowledge',
    'review',
    'propose_mitigation',
    'accept_proposal',
    'reject_proposal',
    'revise_proposal',
    'monitor',
    'resolve',
  ]),
  recommendationId: z.string().trim().min(1).max(120).optional(),
  proposalId: z.string().trim().min(1).max(120).optional(),
  targetGateId: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(500).optional(),
});

export type EvaluateEarlyWarningBody = z.infer<typeof evaluateEarlyWarningBodySchema>;
export type SimulationControlBody = z.infer<typeof simulationControlBodySchema>;
export type ResponseActionBody = z.infer<typeof responseActionBodySchema>;
