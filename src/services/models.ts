export type AirportCode = 'ALL' | 'VABB' | 'VIDP' | 'VOBL' | 'VOCI' | 'VOHS' | 'VOMM';

export type FlightStatus = 'scheduled' | 'enroute' | 'landed' | 'delayed' | 'diverted';

export type GateStatus = 'occupied' | 'free' | 'turnaround' | 'conflict';

export type RiskCategory = 'weather' | 'technical' | 'crew' | 'airspace';

export type RiskSeverity = 'low' | 'medium' | 'high' | 'critical';

export type ImpactLevel = 'low' | 'medium' | 'high';

export type WeatherAdvisoryLevel = 'normal' | 'advisory' | 'warning' | 'severe';

export type WeatherOrigin = 'real' | 'cached' | 'simulated';

export type WeatherProvenance =
  | 'open-meteo'
  | 'open-meteo-cache'
  | 'stored-observation'
  | 'simulated-fallback';

export interface AirportHub {
  code: Exclude<AirportCode, 'ALL'>;
  iata: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  timezone: string;
  activeRunways: string[];
}

export interface Flight {
  id: string;
  flightNumber: string;
  airline: string;
  origin: Exclude<AirportCode, 'ALL'>;
  destination: Exclude<AirportCode, 'ALL'>;
  scheduledDeparture: string;
  scheduledArrival: string;
  estimatedDeparture: string;
  estimatedArrival: string;
  status: FlightStatus;
  delayMinutes: number;
  aircraftType: string;
  gateAssigned: string;
  tailNumber: string;
  route: [number, number][];
  altitudeFt?: number;
  speedKts?: number;
  passengers?: number;
}

export interface LiveTelemetryRecord {
  callsign: string | null;
  icao24: string;
  latitude: number | null;
  longitude: number | null;
  altitudeFt: number | null;
  speedKts: number | null;
  onGround: boolean | null;
  positionTimeUnix: number | null;
  lastContactUnix: number | null;
}

export interface LiveTelemetryResponse {
  status: 'live' | 'cached' | 'empty' | 'unavailable';
  source: string;
  fetchedAt: string | null;
  records: LiveTelemetryRecord[];
  message?: string;
}

export interface LiveWeatherProviderStatus {
  status: 'retrieving' | 'live' | 'cached' | 'empty' | 'unavailable';
  source: 'Open-Meteo';
  fetchedAt: string;
  message?: string;
}

export interface GateScheduleSlot {
  flightId: string;
  flightNumber: string;
  start: string;
  end: string;
  estimatedStart: string;
  estimatedEnd: string;
  isConflict?: boolean;
}

export interface GateAssignmentHistoryEntry {
  timestamp: string;
  flightNumber: string;
  action: string;
  operator: string;
}

export interface Gate {
  id: string;
  code: string;
  airport: Exclude<AirportCode, 'ALL'>;
  terminal: string;
  status: GateStatus;
  assignedFlightId: string | null;
  schedule: GateScheduleSlot[];
  capacity: 'Narrowbody' | 'Widebody' | 'Heavy / A380';
  hasConflict: boolean;
  conflictReason?: string;
  history: GateAssignmentHistoryEntry[];
}

export interface DetectedSignal {
  type: string;
  source: string;
  timestamp: string;
  value: string;
}

export interface AuditTrailEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: 'detected' | 'acknowledged' | 'mitigation_proposed' | 'resolved';
  note: string;
}

export interface RiskEvent {
  id: string;
  type: 'risk' | 'event';
  title: string;
  category: RiskCategory;
  airport: Exclude<AirportCode, 'ALL'>;
  severity: RiskSeverity;
  impact: ImpactLevel;
  probability: number; // 0-100
  score: number; // 0-100 composite simulated score
  detectedSignals: DetectedSignal[];
  relatedFlightIds: string[];
  relatedGateIds: string[];
  predictedOccurrence: string;
  description: string;
  consequences: string[];
  suggestedActions: string[];
  status: 'open' | 'acknowledged' | 'resolved';
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  auditTrail: AuditTrailEntry[];
}

export interface WeatherObservation {
  id: string;
  type: 'METAR' | 'forecast' | 'alert';
  airport: Exclude<AirportCode, 'ALL'>;
  location: string;
  coords: [number, number];
  cellRadiusKm: number;
  conditions: string;
  temperature: number; // Celsius
  wind: {
    speedKts: number;
    gustKts?: number;
    directionDeg: number;
    cardinal: string;
  };
  visibilityKm: number;
  precipitationMmHr: number;
  ceilingFt?: number;
  advisoryLevel: WeatherAdvisoryLevel;
  start: string;
  end: string;
  observedAt?: string;
  fetchedAt?: string;
  origin?: WeatherOrigin;
  provenance?: WeatherProvenance;
  affectedFlightIds: string[];
  linkedRiskIds: string[];
  summary: string;
}

export interface WeatherRiskEvaluationResponse {
  airport: Exclude<AirportCode, 'ALL'>;
  evaluatedAt: string;
  weather: {
    coordinates: [number, number];
    observedAt: string | null;
    fetchedAt: string | null;
    origin: WeatherOrigin;
    provenance: WeatherProvenance;
    advisoryLevel: WeatherAdvisoryLevel;
    temperatureC?: number;
    windSpeedKts?: number;
    windGustKts?: number;
    visibilityKm?: number;
    precipitationMmHr?: number;
  };
  score: number;
  probability: number;
  severity: RiskSeverity;
  impact: ImpactLevel;
  isSimulated: true;
  factors: Array<{
    factor: string;
    weight: number;
    rawMetric: string;
    normalizedScore: number;
    weightedContribution: number;
    explanation: string;
  }>;
}

export interface AlertNotification {
  id: string;
  title: string;
  message: string;
  severity: RiskSeverity;
  airport: Exclude<AirportCode, 'ALL'>;
  linkedRiskId?: string;
  linkedFlightId?: string;
  linkedGateId?: string;
  createdAt: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
}

export interface CorrelationNodeData {
  id: string;
  nodeType: 'weather' | 'flight' | 'gate' | 'risk' | 'disruption';
  label: string;
  subtitle: string;
  airport: Exclude<AirportCode, 'ALL'>;
  severity: RiskSeverity;
  linkedEntityId: string;
  position: { x: number; y: number };
  metrics: Record<string, string>;
}

export interface CorrelationEdgeData {
  id: string;
  source: string;
  target: string;
  relationType: 'triggers' | 'delays' | 'conflicts_with' | 'cascades_to' | 'mitigates';
  strength: number; // 0.1 - 1.0
  label: string;
}

export interface CorrelationDataset {
  nodes: CorrelationNodeData[];
  edges: CorrelationEdgeData[];
}

export interface AnalyticsDataset {
  flightActivitySeries: {
    hour: string;
    departures: number;
    arrivals: number;
    delayed: number;
  }[];
  riskTrendSeries: {
    date: string;
    weather: number;
    technical: number;
    crew: number;
    airspace: number;
  }[];
  delayTrendSeries: {
    date: string;
    avgDelayMin: number;
    onTimePct: number;
    divertedCount: number;
  }[];
  gateConflictHistogram: {
    terminal: string;
    conflicts: number;
    resolved: number;
  }[];
  outcomeAccuracySeries: {
    week: string;
    predictedDisruptions: number;
    simulatedObserved: number;
    precisionPct: number;
  }[];
}

export interface GateReassignmentPayload {
  gateId: string;
  flightId: string;
  targetGateId: string;
  operator: string;
  reason: string;
}

export interface AcknowledgePayload {
  id: string;
  operator: string;
  note?: string;
  resolve?: boolean;
}

export type DateRangeWindow = '6h' | '24h' | '7d';
export type ApiMode = 'mock' | 'api';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'administrator' | 'operator';
  desk: string;
  avatarUrl?: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  token: string;
  expiresIn?: string;
}

export interface ImpactAnalysisResult {
  triggerId: string;
  triggerNode: CorrelationNodeData;
  impactedNodes: CorrelationNodeData[];
  visitedEdges: CorrelationEdgeData[];
  depthByNode: Record<string, number>;
  affectedFlights: Flight[];
  affectedGates: Gate[];
  totalDelayMinutes: number;
  impactSeverity: RiskSeverity;
  mitigationOptions: string[];
  predicted: true;
  simulated: true;
}

export type PredictionSource = 'ml' | 'rule-fallback';

export type TrainingProvenance = 'synthetic' | 'historical' | 'not-applicable';

export interface PredictionModelMetadata {
  name: string;
  version: string;
  source: PredictionSource;
  syntheticTraining: boolean;
  trainingProvenance: TrainingProvenance;
  disclaimer: string;
}

export interface DelayPredictionResponse {
  flightId?: string | null;
  predictedDelayMinutes: number;
  delayClass: 'on_time' | 'minor_delay' | 'delayed' | 'severe_delay';
  probability: number;
  featuresUsed: Record<string, unknown>;
  modelMetadata: PredictionModelMetadata;
}

export interface RiskPredictionResponse {
  predictedSeverity: RiskSeverity;
  probability: number;
  compositeScore: number;
  anomalyFlag: boolean;
  anomalyScore: number;
  featuresUsed: Record<string, unknown>;
  modelMetadata: PredictionModelMetadata;
}

export type ScenarioPresetId =
  | 'normal_operations'
  | 'developing_fog'
  | 'heavy_rain_low_vis'
  | 'strong_winds'
  | 'combined_weather_disruption';

export type SimulationStatus = 'idle' | 'running' | 'paused' | 'completed';

export type InputProvenance = 'simulated' | 'live' | 'cached' | 'unavailable';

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
  mode: 'demo' | 'live';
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
  mode: 'demo' | 'live';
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

export type ResponseLifecycleState =
  | 'new_warning'
  | 'acknowledged'
  | 'under_review'
  | 'mitigation_proposed'
  | 'proposal_accepted'
  | 'proposal_rejected'
  | 'monitoring'
  | 'resolved';

export interface StructuredMitigationRecommendation {
  id: string;
  category:
    | 'potential_flight_delay'
    | 'gate_conflict'
    | 'developing_weather_risk'
    | 'combined_weather_operational';
  title: string;
  rationale: string;
  triggeringFactors: string[];
  targetFlightId: string;
  targetFlightNumber: string;
  sourceGateId?: string;
  sourceGateCode?: string;
  targetGateId?: string;
  targetGateCode?: string;
  expectedBenefit: string;
  limitations: string;
  requiresOperatorApproval: true;
  feasible: boolean;
  feasibilityReason: string;
}

export interface MitigationProposalDto {
  id: string;
  recommendationId: string;
  title: string;
  type: 'gate_reassignment' | 'operational_advisory';
  targetFlightId: string;
  targetFlightNumber: string;
  sourceGateId?: string;
  sourceGateCode?: string;
  targetGateId?: string;
  targetGateCode?: string;
  rationale: string;
  status: 'pending' | 'accepted' | 'rejected' | 'revised';
  proposedBy: string;
  proposedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  feasible: boolean;
  feasibilityReason: string;
}

export interface ResponseTimelineEvent {
  id: string;
  stage: string;
  label: string;
  actor: string;
  timestamp: string;
  note?: string;
}

export interface ImpactBranchSnapshot {
  branch: 'baseline' | 'intervention';
  label: string;
  affectedFlightsCount: number;
  affectedFlightIds: string[];
  affectedGatesCount: number;
  affectedGateIds: string[];
  estimatedDownstreamDelayMinutes: number;
  gateConflictsCount: number;
  conflictingGateIds: string[];
  riskSeverity: RiskSeverity;
  computedAt: string;
}

export interface BaselineVsInterventionComparison {
  isSimulatedCounterfactual: true;
  scenarioId: string;
  scenarioLabel: string;
  proposalId: string;
  proposalTitle: string;
  baseline: ImpactBranchSnapshot;
  intervention: ImpactBranchSnapshot;
  deltas: {
    affectedFlightsDelta: number;
    affectedGatesDelta: number;
    estimatedDelayDeltaMinutes: number;
    gateConflictsDelta: number;
  };
  outcome: 'improved' | 'unchanged' | 'worsened';
  outcomeSummary: string;
}

export interface WarningResponseRecord {
  alertKey: string;
  alertId: string | null;
  flightId: string;
  flightNumber: string;
  airport: string;
  mode: 'demo' | 'live';
  state: ResponseLifecycleState;
  createdAt: string;
  scheduledDeparture: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  firstReviewAt: string | null;
  firstProposalAt: string | null;
  decisionAt: string | null;
  resolvedAt: string | null;
  recommendations: StructuredMitigationRecommendation[];
  proposals: MitigationProposalDto[];
  timeline: ResponseTimelineEvent[];
  comparison: BaselineVsInterventionComparison | null;
}

export interface OperationalResponseMetricsDto {
  mode: 'demo' | 'live';
  isSimulatedMetrics: boolean;
  totalWarnings: number;
  acknowledgedCount: number;
  underReviewOrProposedCount: number;
  acceptedProposalsCount: number;
  rejectedProposalsCount: number;
  resolvedCount: number;
  averageAlertLeadTimeMinutes: number | null;
  averageTimeToAcknowledgeSeconds: number | null;
  averageTimeToFirstReviewSeconds: number | null;
  averageTimeToProposalSeconds: number | null;
  availabilityNote: string;
}

export interface EarlyWarningStatusResponse {
  simulation: SimulationStateDto;
  demo: EarlyWarningCycleSummary | null;
  live: EarlyWarningCycleSummary | null;
  responses?: {
    demo: WarningResponseRecord[];
    live: WarningResponseRecord[];
  };
  metrics?: {
    demo: OperationalResponseMetricsDto;
    live: OperationalResponseMetricsDto;
  };
  scheduler: {
    liveActive: boolean;
    liveIntervalSec: number;
    liveWindowMin: number;
  };
}
