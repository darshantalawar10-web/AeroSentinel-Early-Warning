import type { WeatherObservation } from '@/src/services/models';

type WeatherTimestampContext = {
  type?: WeatherObservation['type'];
  provenance?: WeatherObservation['provenance'];
};

export function getWeatherTimestampLabel({
  type,
  provenance,
}: WeatherTimestampContext): string {
  if (
    type === 'forecast' ||
    provenance === 'open-meteo' ||
    provenance === 'open-meteo-cache'
  ) {
    return 'Forecast for';
  }
  return type === 'METAR' ? 'Observation time' : 'Timestamp';
}
