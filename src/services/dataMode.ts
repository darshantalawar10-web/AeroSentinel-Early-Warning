import type {
  AnalyticsDataset,
  AlertNotification,
  Flight,
  Gate,
  RiskEvent,
  WeatherObservation,
} from './models';

export type OperationalDataMode = 'live' | 'demo';

export interface OperationalDataset {
  flights: Flight[];
  gates: Gate[];
  risks: RiskEvent[];
  weather: WeatherObservation[];
  notifications: AlertNotification[];
  analytics: AnalyticsDataset | null;
}

export function selectOperationalDataset(
  mode: OperationalDataMode,
  demoDataset: OperationalDataset
): OperationalDataset {
  if (mode === 'demo') return demoDataset;
  return {
    flights: [],
    gates: [],
    risks: [],
    weather: [],
    notifications: [],
    analytics: null,
  };
}
