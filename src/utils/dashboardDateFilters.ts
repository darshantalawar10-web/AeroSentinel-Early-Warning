import type {
  AlertNotification,
  DateRangeWindow,
  Flight,
  Gate,
  RiskEvent,
  WeatherObservation,
} from '@/src/services/models';
import { formatIstTime } from '@/src/utils/formatters';

export interface UtcTimeRange {
  startMs: number;
  endMs: number;
}

export interface FlightActivityPoint {
  hour: string;
  departures: number;
  arrivals: number;
  delayed: number;
}

export type DashboardWindowStatus = 'available' | 'missing' | 'stale' | 'outside-window';

export const DEFAULT_DASHBOARD_DATE = '2026-11-30';
export const DEFAULT_DASHBOARD_WINDOW: DateRangeWindow = '24h';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function createUtcTimeRange(
  date: string,
  window: DateRangeWindow
): UtcTimeRange | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const startMs = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(startMs) || new Date(startMs).toISOString().slice(0, 10) !== date) {
    return null;
  }

  const durationMs = window === '6h' ? 6 * HOUR_MS : window === '24h' ? DAY_MS : 7 * DAY_MS;
  return { startMs, endMs: startMs + durationMs };
}

export function isTimestampInUtcRange(timestamp: string, range: UtcTimeRange): boolean {
  const timestampMs = Date.parse(timestamp);
  return Number.isFinite(timestampMs) && timestampMs >= range.startMs && timestampMs < range.endMs;
}

export function overlapsUtcRange(
  start: string,
  end: string,
  range: UtcTimeRange
): boolean {
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  return (
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    startMs < range.endMs &&
    endMs > range.startMs
  );
}

export function filterFlightsInUtcRange(flights: Flight[], range: UtcTimeRange): Flight[] {
  return flights.filter((flight) =>
    overlapsUtcRange(flight.scheduledDeparture, flight.scheduledArrival, range)
  );
}

export function filterRisksInUtcRange(risks: RiskEvent[], range: UtcTimeRange): RiskEvent[] {
  return risks.filter((risk) => isTimestampInUtcRange(risk.predictedOccurrence, range));
}

export function filterAlertsInUtcRange(
  alerts: AlertNotification[],
  range: UtcTimeRange
): AlertNotification[] {
  return alerts.filter((alert) => isTimestampInUtcRange(alert.createdAt, range));
}

export function filterWeatherInUtcRange(
  observations: WeatherObservation[],
  range: UtcTimeRange
): WeatherObservation[] {
  return observations.filter((observation) =>
    overlapsUtcRange(observation.start, observation.end, range)
  );
}

export function filterGatesInUtcRange(gates: Gate[], range: UtcTimeRange): Gate[] {
  return gates.filter(
    (gate) =>
      gate.schedule.some((slot) => overlapsUtcRange(slot.start, slot.end, range)) ||
      gate.history.some((entry) => isTimestampInUtcRange(entry.timestamp, range))
  );
}

export function getDashboardWindowStatus(
  matchingCount: number,
  totalCount: number,
  latestTimestamp: string | null,
  range: UtcTimeRange
): DashboardWindowStatus {
  if (matchingCount > 0) return 'available';
  if (totalCount === 0) return 'missing';

  const latestTimestampMs = latestTimestamp ? Date.parse(latestTimestamp) : Number.NaN;
  return Number.isFinite(latestTimestampMs) && latestTimestampMs < range.startMs
    ? 'stale'
    : 'outside-window';
}

export function getLatestTimestamp(timestamps: Array<string | null | undefined>): string | null {
  let latestTimestamp: string | null = null;
  let latestTimestampMs = Number.NEGATIVE_INFINITY;

  for (const timestamp of timestamps) {
    if (!timestamp) continue;
    const timestampMs = Date.parse(timestamp);
    if (Number.isFinite(timestampMs) && timestampMs > latestTimestampMs) {
      latestTimestamp = timestamp;
      latestTimestampMs = timestampMs;
    }
  }

  return latestTimestamp;
}

export function buildFlightActivitySeries(
  flights: Flight[],
  range: UtcTimeRange,
  window: DateRangeWindow
): FlightActivityPoint[] {
  const bucketMs = window === '6h' ? HOUR_MS : window === '24h' ? 2 * HOUR_MS : DAY_MS;
  const bucketCount = Math.ceil((range.endMs - range.startMs) / bucketMs);
  const points = Array.from({ length: bucketCount }, (_, index) => {
    const bucketTime = range.startMs + index * bucketMs;
    const hour =
      window === '7d'
        ? `${new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            timeZone: 'Asia/Kolkata',
          }).format(new Date(bucketTime))} IST`
        : formatIstTime(bucketTime);
    return { hour, departures: 0, arrivals: 0, delayed: 0 };
  });

  for (const flight of flights) {
    const departureMs = Date.parse(flight.scheduledDeparture);
    const arrivalMs = Date.parse(flight.scheduledArrival);
    const departureBucket =
      Number.isFinite(departureMs) &&
      departureMs >= range.startMs &&
      departureMs < range.endMs
        ? Math.floor((departureMs - range.startMs) / bucketMs)
        : -1;
    const arrivalBucket =
      Number.isFinite(arrivalMs) &&
      arrivalMs >= range.startMs &&
      arrivalMs < range.endMs
        ? Math.floor((arrivalMs - range.startMs) / bucketMs)
        : -1;

    if (departureBucket >= 0) points[departureBucket].departures += 1;
    if (arrivalBucket >= 0) points[arrivalBucket].arrivals += 1;

    if (flight.status === 'delayed' || flight.status === 'diverted' || flight.delayMinutes >= 15) {
      const delayedBuckets = new Set([departureBucket, arrivalBucket].filter((index) => index >= 0));
      for (const index of delayedBuckets) points[index].delayed += 1;
    }
  }

  return points;
}
