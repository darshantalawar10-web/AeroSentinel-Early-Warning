import type { ImpactLevel, RiskSeverity, WeatherAdvisoryLevel } from '@prisma/client';

export interface RiskScoringInput {
  weatherAdvisoryLevel: WeatherAdvisoryLevel;
  windGustKts?: number;
  visibilityKm?: number;
  gateConflictCount: number;
  gateOverlapMinutes: number;
  delayedFlightsCount: number;
  totalAirportFlights: number;
  maxFlightDelayMinutes: number;
  crewOrTechnicalSignals: number;
}

export interface RiskFactorContribution {
  factor: string;
  weight: number;
  rawMetric: string;
  normalizedScore: number;
  weightedContribution: number;
  explanation: string;
}

export interface ExplainableRiskScoreResult {
  score: number;
  probability: number;
  severity: RiskSeverity;
  impact: ImpactLevel;
  isSimulated: true;
  factors: RiskFactorContribution[];
}

const WEATHER_SEVERITY_BASE: Record<WeatherAdvisoryLevel, number> = {
  normal: 8,
  advisory: 32,
  warning: 68,
  severe: 92,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeExplainableRiskScore(input: RiskScoringInput): ExplainableRiskScoreResult {
  // 1. Weather severity factor (weight 0.35)
  let weatherNorm = WEATHER_SEVERITY_BASE[input.weatherAdvisoryLevel];
  if (typeof input.windGustKts === 'number' && input.windGustKts >= 35) {
    weatherNorm = Math.max(weatherNorm, 85);
  }
  if (typeof input.visibilityKm === 'number' && input.visibilityKm <= 0.8) {
    weatherNorm = Math.max(weatherNorm, 82);
  }
  const weatherContribution = Number((weatherNorm * 0.35).toFixed(1));

  // 2. Gate conflict & turnaround overlap factor (weight 0.30)
  const gateNorm = clamp(
    input.gateConflictCount * 28 + input.gateOverlapMinutes * 1.6,
    0,
    100
  );
  const gateContribution = Number((gateNorm * 0.3).toFixed(1));

  // 3. Flight delay pressure factor (weight 0.20)
  const delayRatio =
    input.totalAirportFlights > 0
      ? (input.delayedFlightsCount / input.totalAirportFlights) * 100
      : 0;
  const delayNorm = clamp(delayRatio * 0.65 + input.maxFlightDelayMinutes * 0.75, 0, 100);
  const delayContribution = Number((delayNorm * 0.2).toFixed(1));

  // 4. Crew / technical signal factor (weight 0.15)
  const crewTechNorm = clamp(input.crewOrTechnicalSignals * 35, 0, 100);
  const crewTechContribution = Number((crewTechNorm * 0.15).toFixed(1));

  const compositeScore = Math.round(
    clamp(
      weatherContribution + gateContribution + delayContribution + crewTechContribution,
      5,
      99
    )
  );

  const probability = Math.round(
    clamp(compositeScore * 0.88 + (input.gateConflictCount > 0 ? 8 : 0), 10, 96)
  );

  const severity: RiskSeverity =
    compositeScore >= 85
      ? 'critical'
      : compositeScore >= 65
        ? 'high'
        : compositeScore >= 40
          ? 'medium'
          : 'low';

  const impact: ImpactLevel =
    compositeScore >= 72 || input.gateOverlapMinutes >= 20
      ? 'high'
      : compositeScore >= 42
        ? 'medium'
        : 'low';

  return {
    score: compositeScore,
    probability,
    severity,
    impact,
    isSimulated: true,
    factors: [
      {
        factor: 'Meteorological Severity',
        weight: 0.35,
        rawMetric: `${input.weatherAdvisoryLevel} (gusts=${input.windGustKts ?? 0}kt, vis=${input.visibilityKm ?? 10}km)`,
        normalizedScore: Math.round(weatherNorm),
        weightedContribution: weatherContribution,
        explanation: 'Assesses convective gusts, icing, and LVP ceiling constraints on approach rates.',
      },
      {
        factor: 'Gate & Turnaround Contention',
        weight: 0.3,
        rawMetric: `${input.gateConflictCount} conflicts (${input.gateOverlapMinutes}m max overlap)`,
        normalizedScore: Math.round(gateNorm),
        weightedContribution: gateContribution,
        explanation: 'Captures stand occupancy overrun and compressed turn buffers between rotations.',
      },
      {
        factor: 'Hub Delay Pressure',
        weight: 0.2,
        rawMetric: `${input.delayedFlightsCount}/${input.totalAirportFlights} delayed (max ${input.maxFlightDelayMinutes}m)`,
        normalizedScore: Math.round(delayNorm),
        weightedContribution: delayContribution,
        explanation: 'Reflects active inbound holding and departure queue backlog.',
      },
      {
        factor: 'Crew Legality & Technical Health',
        weight: 0.15,
        rawMetric: `${input.crewOrTechnicalSignals} active signals`,
        normalizedScore: Math.round(crewTechNorm),
        weightedContribution: crewTechContribution,
        explanation: 'Tracks FDP duty-margin compression and ACARS/GSE maintenance advisories.',
      },
    ],
  };
}
