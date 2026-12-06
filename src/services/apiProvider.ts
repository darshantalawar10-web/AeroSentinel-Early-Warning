import type {
  AcknowledgePayload,
  AirportCode,
  AirportHub,
  AlertNotification,
  AnalyticsDataset,
  AuthSessionResponse,
  AuthUser,
  CorrelationDataset,
  DelayPredictionResponse,
  EarlyWarningCycleSummary,
  EarlyWarningStatusResponse,
  Flight,
  Gate,
  GateReassignmentPayload,
  ImpactAnalysisResult,
  LiveTelemetryResponse,
  OperationalResponseMetricsDto,
  RiskEvent,
  RiskPredictionResponse,
  ScenarioPresetId,
  SimulationStateDto,
  WarningResponseRecord,
  WeatherObservation,
  WeatherRiskEvaluationResponse,
} from './models';
import { createWeatherRequestPath } from './weatherRequest';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000/api';

const TOKEN_STORAGE_KEY = 'aerosentinel_token';
const USER_STORAGE_KEY = 'aerosentinel_user';
export const UNAUTHORIZED_EVENT = 'aerosentinel:unauthorized';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function setStoredSession(session: AuthSessionResponse): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, session.token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(session.user));
  } catch {
    // Ignore storage quota errors in restricted iframe contexts
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  if (text) {
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
      if (parsed?.error?.message) return parsed.error.message;
      if (parsed?.message) return parsed.message;
    } catch {
      return text;
    }
  }
  return response.statusText || `HTTP ${response.status}`;
}

async function request<T>(
  path: string,
  options?: RequestInit & { skipAuthRedirect?: boolean; allowNotFound?: boolean }
): Promise<T> {
  const token = getStoredToken();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers || {}),
    },
  });

  if (options?.allowNotFound && response.status === 404) {
    return null as T;
  }

  if (response.status === 401 && !options?.skipAuthRedirect) {
    clearStoredSession();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new Error(`API ${response.status}: ${message}`);
  }

  return response.json() as Promise<T>;
}

const airportQuery = (airport?: AirportCode) =>
  airport && airport !== 'ALL' ? `?airport=${encodeURIComponent(airport)}` : '';

export const apiProvider = {
  resetStore(): void {
    // Server PostgreSQL state is persistent; no client reset performed in api mode
  },

  async login(email: string, password: string): Promise<AuthSessionResponse> {
    const session = await request<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({ email, password }),
    });
    setStoredSession(session);
    return session;
  },

  async register(payload: {
    name: string;
    email: string;
    password: string;
    role?: 'operator' | 'administrator';
    desk?: string;
  }): Promise<AuthSessionResponse> {
    const session = await request<AuthSessionResponse>('/auth/register', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify(payload),
    });
    setStoredSession(session);
    return session;
  },

  async getCurrentUser(): Promise<{ user: AuthUser }> {
    return request<{ user: AuthUser }>('/auth/me');
  },

  async logout(): Promise<void> {
    try {
      if (getStoredToken()) {
        await request<{ message: string }>('/auth/logout', {
          method: 'POST',
          skipAuthRedirect: true,
        });
      }
    } finally {
      clearStoredSession();
    }
  },

  getAirports(): Promise<AirportHub[]> {
    return request<AirportHub[]>('/airports');
  },

  getFlights(airport?: AirportCode): Promise<Flight[]> {
    return request<Flight[]>(`/flights${airportQuery(airport)}`);
  },

  getLiveTelemetry(): Promise<LiveTelemetryResponse> {
    return request<LiveTelemetryResponse>('/flights/live');
  },

  getFlightById(id: string): Promise<Flight | null> {
    return request<Flight | null>(`/flights/${encodeURIComponent(id)}`, {
      allowNotFound: true,
    });
  },

  getGates(airport?: AirportCode): Promise<Gate[]> {
    return request<Gate[]>(`/gates${airportQuery(airport)}`);
  },

  getRisks(airport?: AirportCode): Promise<RiskEvent[]> {
    return request<RiskEvent[]>(`/risks${airportQuery(airport)}`);
  },

  getRiskById(id: string): Promise<RiskEvent | null> {
    return request<RiskEvent | null>(`/risks/${encodeURIComponent(id)}`, {
      allowNotFound: true,
    });
  },

  getWeather(airport?: AirportCode, options?: { live?: boolean }): Promise<WeatherObservation[]> {
    return request<WeatherObservation[]>(createWeatherRequestPath(airport, options?.live === true));
  },

  evaluateHubRisk(payload: {
    airport: Exclude<AirportCode, 'ALL'>;
    useLiveWeather: boolean;
  }): Promise<WeatherRiskEvaluationResponse> {
    return request<WeatherRiskEvaluationResponse>('/risks/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getNotifications(airport?: AirportCode): Promise<AlertNotification[]> {
    return request<AlertNotification[]>(`/alerts${airportQuery(airport)}`);
  },

  getCorrelationGraph(airport?: AirportCode): Promise<CorrelationDataset> {
    return request<CorrelationDataset>(`/events/correlations${airportQuery(airport)}`);
  },

  getAnalytics(airport?: AirportCode): Promise<AnalyticsDataset> {
    return request<AnalyticsDataset>(`/analytics${airportQuery(airport)}`);
  },

  getImpactAnalysis(triggerId: string): Promise<ImpactAnalysisResult> {
    return request<ImpactAnalysisResult>(
      `/impact-analysis/${encodeURIComponent(triggerId)}`
    );
  },

  predictDelay(payload: {
    flightId?: string;
    airport: Exclude<AirportCode, 'ALL'>;
    weatherSeverity?: 'normal' | 'advisory' | 'warning' | 'severe';
    windSpeedKts?: number;
    visibilityKm?: number;
    scheduledDepartureHour?: number;
    gateOverlapMinutes?: number;
  }): Promise<DelayPredictionResponse> {
    return request<DelayPredictionResponse>('/ai/predict-delay', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  predictRisk(payload: {
    riskAlertId?: string;
    airport: Exclude<AirportCode, 'ALL'>;
    category?: 'weather' | 'technical' | 'crew' | 'airspace';
    weatherScore?: number;
    gateOverlapMinutes?: number;
    holdingFlights?: number;
  }): Promise<RiskPredictionResponse> {
    return request<RiskPredictionResponse>('/ai/predict-risk', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAiHealth(): Promise<{
    mlService: 'reachable' | 'degraded';
    fallbackMode: string;
    models: unknown[];
  }> {
    return request('/ai/health');
  },

  getEarlyWarningStatus(): Promise<EarlyWarningStatusResponse> {
    return request<EarlyWarningStatusResponse>('/early-warning/status');
  },

  evaluateEarlyWarning(payload: {
    mode: 'demo' | 'live';
    airport?: Exclude<AirportCode, 'ALL'>;
  }): Promise<{ simulation: SimulationStateDto; cycle: EarlyWarningCycleSummary }> {
    return request('/early-warning/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  controlEarlyWarningSimulation(payload: {
    action: 'start' | 'pause' | 'resume' | 'reset' | 'replay' | 'select' | 'step';
    scenarioId?: ScenarioPresetId;
    speedMultiplier?: number;
    predictionWindowMin?: number;
    evaluationIntervalSec?: number;
  }): Promise<{ simulation: SimulationStateDto; latestDemoCycle: EarlyWarningCycleSummary | null }> {
    return request('/early-warning/simulation/control', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  performEarlyWarningResponseAction(payload: {
    alertKey: string;
    action:
      | 'acknowledge'
      | 'review'
      | 'propose_mitigation'
      | 'accept_proposal'
      | 'reject_proposal'
      | 'revise_proposal'
      | 'monitor'
      | 'resolve';
    recommendationId?: string;
    proposalId?: string;
    targetGateId?: string;
    note?: string;
  }): Promise<{ record: WarningResponseRecord; metrics: OperationalResponseMetricsDto }> {
    return request('/early-warning/response', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  acknowledgeAlert(payload: AcknowledgePayload): Promise<AlertNotification> {
    return request<AlertNotification>(`/alerts/${encodeURIComponent(payload.id)}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  acknowledgeRisk(payload: AcknowledgePayload): Promise<RiskEvent> {
    return request<RiskEvent>(`/risks/${encodeURIComponent(payload.id)}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  proposeGateAssignment(payload: GateReassignmentPayload): Promise<{
    sourceGate: Gate;
    targetGate: Gate;
  }> {
    return request<{ sourceGate: Gate; targetGate: Gate }>(
      `/gates/${encodeURIComponent(payload.gateId)}/reassign`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
};
