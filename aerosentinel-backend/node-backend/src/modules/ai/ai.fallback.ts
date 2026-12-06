import type { RiskSeverity } from '@prisma/client';
import type { PredictDelayBody, PredictRiskBody } from './ai.schema.js';
import type { PredictionModelMetadata } from './ai.types.js';

export interface DelayPredictionResult {
  flightId?: string | null;
  predictedDelayMinutes: number;
  delayClass: 'on_time' | 'minor_delay' | 'delayed' | 'severe_delay';
  probability: number;
  featuresUsed: Record<string, unknown>;
  modelMetadata: PredictionModelMetadata;
}

export interface RiskPredictionResult {
  predictedSeverity: RiskSeverity;
  probability: number;
  compositeScore: number;
  anomalyFlag: boolean;
  anomalyScore: number;
  featuresUsed: Record<string, unknown>;
  modelMetadata: PredictionModelMetadata;
}

const WEATHER_WEIGHT: Record<PredictDelayBody['weatherSeverity'], number> = {
  normal: 0,
  advisory: 10,
  warning: 22,
  severe: 36,
};

export function predictDelayRuleFallback(input: PredictDelayBody): DelayPredictionResult {
  const weatherAdd = WEATHER_WEIGHT[input.weatherSeverity];
  const windAdd = Math.max(0, input.windSpeedKts - 22) * 0.65;
  const visAdd = Math.max(0, 4 - input.visibilityKm) * 4.5;
  const peakAdd = input.scheduledDepartureHour >= 8 && input.scheduledDepartureHour <= 19 ? 4 : 0;
  const overlapAdd = input.gateOverlapMinutes * 0.75;

  const predictedDelayMinutes = Math.min(
    180,
    Math.max(0, Math.round(weatherAdd + windAdd + visAdd + peakAdd + overlapAdd))
  );

  const delayClass: DelayPredictionResult['delayClass'] =
    predictedDelayMinutes < 10
      ? 'on_time'
      : predictedDelayMinutes < 25
        ? 'minor_delay'
        : predictedDelayMinutes < 60
          ? 'delayed'
          : 'severe_delay';

  const probability = Number(
    Math.min(0.95, Math.max(0.55, 0.68 + weatherAdd / 120)).toFixed(2)
  );

  return {
    ...(input.flightId ? { flightId: input.flightId } : {}),
    predictedDelayMinutes,
    delayClass,
    probability,
    featuresUsed: { ...input },
    modelMetadata: {
      name: 'rule-delay-fallback-v1',
      version: '1.0.0-rule',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
      source: 'rule-fallback',
      disclaimer:
        'EXPERIMENTAL: deterministic rule-based fallback; not validated on operational outcomes or for operational decisions.',
    },
  };
}

export function predictRiskRuleFallback(input: PredictRiskBody): RiskPredictionResult {
  const gateComponent = Math.min(100, input.gateOverlapMinutes * 2.2);
  const holdingComponent = Math.min(100, input.holdingFlights * 16);
  const categoryBoost = input.category === 'weather' ? 4 : 0;

  const compositeScore = Math.min(
    99,
    Math.max(
      5,
      Math.round(
        input.weatherScore * 0.45 +
          gateComponent * 0.35 +
          holdingComponent * 0.2 +
          categoryBoost
      )
    )
  );

  const predictedSeverity: RiskSeverity =
    compositeScore >= 74
      ? 'critical'
      : compositeScore >= 54
        ? 'high'
        : compositeScore >= 34
          ? 'medium'
          : 'low';

  const probability = Number(Math.min(0.96, Math.max(0.55, compositeScore / 100)).toFixed(2));
  const anomalyFlag = compositeScore >= 74 || input.holdingFlights >= 4 || input.gateOverlapMinutes >= 30;

  return {
    predictedSeverity,
    probability,
    compositeScore,
    anomalyFlag,
    anomalyScore: anomalyFlag ? -0.18 : 0.12,
    featuresUsed: { ...input },
    modelMetadata: {
      name: 'rule-risk-fallback-v1',
      version: '1.0.0-rule',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
      source: 'rule-fallback',
      disclaimer:
        'EXPERIMENTAL: deterministic rule-based fallback; not validated on operational outcomes or for operational decisions.',
    },
  };
}
