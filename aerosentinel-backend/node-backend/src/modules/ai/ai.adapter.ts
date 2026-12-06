import { z } from 'zod';
import type { DelayPredictionResult, RiskPredictionResult } from './ai.fallback.js';
import type { PredictionModelMetadata } from './ai.types.js';

const rawMlModelMetadataSchema = z
  .object({
    name: z.string().trim().min(1),
    version: z.string().trim().min(1),
    source: z.literal('ml'),
    syntheticTraining: z.boolean(),
    trainingProvenance: z.enum(['synthetic', 'historical']).optional(),
    dataSource: z.string().trim().min(1).optional(),
    trainingRows: z.number().int().positive().optional(),
    featureCount: z.number().int().positive().optional(),
    sklearnVersion: z.string().trim().min(1).nullable().optional(),
    validationMetrics: z.record(z.string(), z.unknown()).nullable().optional(),
    disclaimer: z.string().trim().min(1),
  })
  .strict()
  .superRefine((metadata, ctx) => {
    if (
      metadata.trainingProvenance !== undefined &&
      metadata.syntheticTraining !== (metadata.trainingProvenance === 'synthetic')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['trainingProvenance'],
        message: 'syntheticTraining must agree with trainingProvenance',
      });
    }
  });

const rawDelayPredictionSchema = z
  .object({
    flightId: z.string().nullable().optional(),
    predictedDelayMinutes: z.number().int().nonnegative(),
    delayClass: z.enum(['on_time', 'minor_delay', 'delayed', 'severe_delay']),
    probability: z.number().min(0).max(1),
    featuresUsed: z.record(z.string(), z.unknown()),
    modelMetadata: rawMlModelMetadataSchema,
  })
  .strict();

const rawRiskPredictionSchema = z
  .object({
    predictedSeverity: z.enum(['low', 'medium', 'high', 'critical']),
    probability: z.number().min(0).max(1),
    compositeScore: z.number().int().min(0).max(100),
    anomalyFlag: z.boolean(),
    anomalyScore: z.number(),
    featuresUsed: z.record(z.string(), z.unknown()),
    modelMetadata: rawMlModelMetadataSchema,
  })
  .strict();

type RawMlModelMetadata = z.infer<typeof rawMlModelMetadataSchema>;

/**
 * Normalize FastAPI ML metadata into the canonical Node PredictionModelMetadata shape.
 * Preserves explicit provenance when provided (after consistency check) and derives
 * 'synthetic' vs 'historical' from syntheticTraining when omitted by ml-service v2.0.0.
 */
export function normalizeMlModelMetadata(raw: RawMlModelMetadata): PredictionModelMetadata {
  const trainingProvenance =
    raw.trainingProvenance ?? (raw.syntheticTraining ? 'synthetic' : 'historical');

  return {
    name: raw.name,
    version: raw.version,
    source: raw.source,
    syntheticTraining: raw.syntheticTraining,
    trainingProvenance,
    disclaimer: raw.disclaimer,
    ...(raw.dataSource !== undefined ? { dataSource: raw.dataSource } : {}),
    ...(raw.trainingRows !== undefined ? { trainingRows: raw.trainingRows } : {}),
    ...(raw.featureCount !== undefined ? { featureCount: raw.featureCount } : {}),
    ...(raw.sklearnVersion !== undefined ? { sklearnVersion: raw.sklearnVersion } : {}),
    ...(raw.validationMetrics !== undefined ? { validationMetrics: raw.validationMetrics } : {}),
  };
}

export function parseDelayPredictionResponse(payload: unknown): DelayPredictionResult {
  const parsed = rawDelayPredictionSchema.parse(payload);
  return {
    ...(parsed.flightId !== undefined ? { flightId: parsed.flightId } : {}),
    predictedDelayMinutes: parsed.predictedDelayMinutes,
    delayClass: parsed.delayClass,
    probability: parsed.probability,
    featuresUsed: parsed.featuresUsed,
    modelMetadata: normalizeMlModelMetadata(parsed.modelMetadata),
  };
}

export function parseRiskPredictionResponse(payload: unknown): RiskPredictionResult {
  const parsed = rawRiskPredictionSchema.parse(payload);
  return {
    predictedSeverity: parsed.predictedSeverity,
    probability: parsed.probability,
    compositeScore: parsed.compositeScore,
    anomalyFlag: parsed.anomalyFlag,
    anomalyScore: parsed.anomalyScore,
    featuresUsed: parsed.featuresUsed,
    modelMetadata: normalizeMlModelMetadata(parsed.modelMetadata),
  };
}
