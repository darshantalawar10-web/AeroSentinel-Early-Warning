import type { RiskSeverity } from '@prisma/client';
import type { PredictionSource, TrainingProvenance } from '../ai/ai.types.js';

export type OperationalMode = 'demo' | 'live';

export type ScenarioPresetId =
  | 'normal_operations'
  | 'developing_fog'
  | 'heavy_rain_low_vis'
  | 'strong_winds'
  | 'combined_weather_disruption';

export type SimulationStatus = 'idle' | 'running' | 'paused' | 'completed';

export type InputProvenance = 'simulated' | 'live' | 'cached' | 'unavailable';

export interface CandidateWeatherInputs {
  weatherSeverity: 'normal' | 'advisory' | 'warning' | 'severe';
  weatherCode?: number;
  weatherDesc?: string;
  visibilityMeters: number;
  windSpeedKmh: number;
  precipMm: number;
  humidityPct: number;
  pressureHpa: number;
  cloudCoverPct: number;
}

export interface EarlyWarningCandidateFlight {
  flightId: string;
  flightNumber: string;
  airline: string;
  origin: string;
  destination: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  status: 'scheduled' | 'delayed';
  inputProvenance: InputProvenance;
  providerStatus: string;
  providerFetchedAt: string | null;
  weather: CandidateWeatherInputs;
  gateOverlapMinutes: number;
  holdingFlights: number;
  distanceKm: number;
  originDailyFlights: number;
  routeFrequency: number;
  liveDepartureDelayMinutes?: number;
}

export interface ScenarioPresetInfo {
  id: ScenarioPresetId;
  name: string;
  description: string;
  targetHub: string;
  totalStages: number;
}

export interface DownstreamImpactSummary {
  triggerId: string;
  affectedFlightIds: string[];
  affectedGateIds: string[];
  totalDelayMinutes: number;
  impactSeverity: RiskSeverity;
  simulated: boolean;
}

export interface EarlyWarningEvaluationResult {
  flightId: string;
  flightNumber: string;
  airline: string;
  origin: string;
  destination: string;
  scheduledDeparture: string;
  mode: OperationalMode;
  predictedDelayMinutes: number;
  delayClass: 'on_time' | 'minor_delay' | 'delayed' | 'severe_delay';
  delayProbability: number;
  predictedRiskSeverity: RiskSeverity;
  riskProbability: number;
  compositeScore: number;
  anomalyFlag: boolean;
  anomalyScore: number;
  qualifiesForWarning: boolean;
  warningSeverity: RiskSeverity;
  contributingSignals: string[];
  recommendations: string[];
  inputProvenance: InputProvenance;
  modelTrainingProvenance: TrainingProvenance;
  predictionSource: PredictionSource;
  syntheticTraining: boolean;
  modelName: string;
  modelVersion: string;
  predictedAt: string;
  alertId: string | null;
  alertCode: string | null;
  alertAction: 'created' | 'updated' | 'unchanged' | 'none';
  downstreamImpact: DownstreamImpactSummary | null;
}

export interface EarlyWarningCycleSummary {
  mode: OperationalMode;
  evaluatedAt: string;
  dataStatus: 'ok' | 'insufficient_data' | 'unavailable';
  statusMessage: string;
  providerSources: {
    schedules: string;
    weather: string;
    telemetry: string;
    weatherFetchedAt: string | null;
    telemetryFetchedAt: string | null;
  };
  eligibleFlightsCount: number;
  warningsCount: number;
  evaluations: EarlyWarningEvaluationResult[];
}

export interface SimulationStateDto {
  scenarioId: ScenarioPresetId;
  scenarioName: string;
  status: SimulationStatus;
  currentStageIndex: number;
  totalStages: number;
  stageLabel: string;
  simulatedClockIso: string;
  speedMultiplier: number;
  predictionWindowMin: number;
  evaluationIntervalSec: number;
  lastEvaluatedAt: string | null;
  evaluationsCount: number;
  isEvaluating: boolean;
  scenarios: ScenarioPresetInfo[];
}
