import type { AirportCode } from './models';

export function createWeatherRequestPath(airport?: AirportCode, live = false): string {
  const query = new URLSearchParams();
  if (airport && airport !== 'ALL') {
    query.set('airport', airport);
  }
  if (live) {
    query.set('live', 'true');
  }

  const search = query.toString();
  return `/weather${search ? `?${search}` : ''}`;
}
