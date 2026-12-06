import type { WeatherAdvisoryLevel } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';

export type WeatherOrigin = 'real' | 'cached' | 'simulated';
export type WeatherProvenance =
  | 'open-meteo'
  | 'open-meteo-cache'
  | 'stored-observation'
  | 'simulated-fallback';

export interface HourlyWeatherPoint {
  time: string;
  temperatureC: number;
  windSpeedKts: number;
  windGustKts: number;
  windDirectionDeg: number;
  precipitationMmHr: number;
  visibilityKm: number;
  conditions: string;
  advisoryLevel: WeatherAdvisoryLevel;
}

export interface OpenMeteoForecastResult {
  airport: string;
  origin: WeatherOrigin;
  provenance: WeatherProvenance;
  fetchedAt: string;
  hourly: HourlyWeatherPoint[];
}

const forecastCache = new Map<string, { expiresAt: number; payload: OpenMeteoForecastResult }>();

export function clearWeatherCache(): void {
  forecastCache.clear();
}

export function deriveConditionsFromMetrics(
  precipitationMmHr: number,
  windGustKts: number,
  visibilityKm: number,
  temperatureC: number
): { conditions: string; advisoryLevel: WeatherAdvisoryLevel } {
  if (windGustKts >= 38 || precipitationMmHr >= 15) {
    return { conditions: 'Convective Squall / High Gusts', advisoryLevel: 'severe' };
  }
  if (visibilityKm <= 0.8) {
    return { conditions: 'Dense Fog / Low Visibility Procedures', advisoryLevel: 'warning' };
  }
  if (temperatureC <= 0 && precipitationMmHr > 0.2) {
    return { conditions: 'Freezing Precipitation / Icing Risk', advisoryLevel: 'warning' };
  }
  if (windGustKts >= 22 || precipitationMmHr >= 3 || visibilityKm < 5) {
    return { conditions: 'Gusty Winds / Reduced Visibility', advisoryLevel: 'advisory' };
  }
  return { conditions: 'Nominal VFR / Clear Operations', advisoryLevel: 'normal' };
}

export async function fetchOpenMeteoForecast(
  params: {
    airportCode: string;
    lat: number;
    lng: number;
    hours: number;
    fallbackCurrent?: {
      temperature: number;
      windSpeedKts: number;
      windGustKts?: number | null;
      windDirectionDeg?: number;
      precipitationMmHr: number;
      visibilityKm: number;
      conditions: string;
      advisoryLevel: WeatherAdvisoryLevel;
      origin?: WeatherOrigin;
      observedAt?: string;
    };
  },
  fetchImpl: typeof fetch = fetch
): Promise<OpenMeteoForecastResult> {
  const { airportCode, lat, lng, hours, fallbackCurrent } = params;
  const cacheKey = `${airportCode}:${hours}`;
  const now = Date.now();
  const cached = forecastCache.get(cacheKey);

  if (cached && cached.expiresAt > now) {
    return {
      ...cached.payload,
      origin: 'cached',
      provenance: 'open-meteo-cache',
    };
  }

  const forecastDays = Math.min(3, Math.max(1, Math.ceil(hours / 24)));
  const url = `${env.OPEN_METEO_BASE_URL}/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m,visibility&wind_speed_unit=kn&forecast_days=${forecastDays}&timezone=UTC`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);

  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }

    const json = (await response.json()) as {
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        precipitation?: number[];
        wind_speed_10m?: number[];
        wind_gusts_10m?: number[];
        wind_direction_10m?: number[];
        visibility?: number[];
      };
    };

    const times = json.hourly?.time ?? [];
    if (times.length === 0) {
      throw new Error('Open-Meteo returned empty hourly array');
    }

    const sliceCount = Math.min(hours, times.length);
    const hourly: HourlyWeatherPoint[] = [];

    for (let i = 0; i < sliceCount; i += 1) {
      const time = times[i].endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(times[i])
        ? times[i]
        : `${times[i]}Z`;
      if (!Number.isFinite(Date.parse(time))) {
        throw new Error(`Open-Meteo returned an invalid hourly timestamp at index ${i}`);
      }

      const readMetric = (values: number[] | undefined, field: string) => {
        const value = values?.[i];
        if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          (value < 0 && field !== 'temperature_2m')
        ) {
          throw new Error(`Open-Meteo returned unusable ${field} at index ${i}`);
        }
        return value;
      };
      const temp = Number(readMetric(json.hourly?.temperature_2m, 'temperature_2m').toFixed(1));
      const precip = Number(readMetric(json.hourly?.precipitation, 'precipitation').toFixed(1));
      const windSpeed = Math.round(readMetric(json.hourly?.wind_speed_10m, 'wind_speed_10m'));
      const windGust = Math.round(readMetric(json.hourly?.wind_gusts_10m, 'wind_gusts_10m'));
      const windDirection = readMetric(json.hourly?.wind_direction_10m, 'wind_direction_10m');
      const visMeters = readMetric(json.hourly?.visibility, 'visibility');
      const visKm = Number((visMeters / 1000).toFixed(2));
      const derived = deriveConditionsFromMetrics(precip, windGust, visKm, temp);

      hourly.push({
        time,
        temperatureC: temp,
        windSpeedKts: windSpeed,
        windGustKts: windGust,
        windDirectionDeg: windDirection,
        precipitationMmHr: precip,
        visibilityKm: visKm,
        conditions: derived.conditions,
        advisoryLevel: derived.advisoryLevel,
      });
    }

    const result: OpenMeteoForecastResult = {
      airport: airportCode,
      origin: 'real',
      provenance: 'open-meteo',
      fetchedAt: new Date().toISOString(),
      hourly,
    };

    forecastCache.set(cacheKey, {
      expiresAt: now + env.WEATHER_CACHE_TTL_SEC * 1000,
      payload: result,
    });

    return result;
  } catch (err) {
    logger.warn('Open-Meteo adapter unavailable, returning simulated DB-derived baseline', {
      airport: airportCode,
      error: err instanceof Error ? err.message : String(err),
    });

    const baseTemp = fallbackCurrent?.temperature ?? 12;
    const baseWind = fallbackCurrent?.windSpeedKts ?? 14;
    const baseGust = fallbackCurrent?.windGustKts ?? baseWind + 6;
    const basePrecip = fallbackCurrent?.precipitationMmHr ?? 0;
    const baseVis = fallbackCurrent?.visibilityKm ?? 10;
    const baseCond = fallbackCurrent?.conditions ?? 'Simulated Baseline Weather';
    const baseAdv = fallbackCurrent?.advisoryLevel ?? 'normal';

    const fallbackTimestamp = fallbackCurrent?.observedAt
      ? Date.parse(fallbackCurrent.observedAt)
      : Number.NaN;
    const startMs = Number.isFinite(fallbackTimestamp) ? fallbackTimestamp : Date.now();
    const hourly: HourlyWeatherPoint[] = Array.from({ length: hours }, (_, idx) => ({
      time: new Date(startMs + idx * 3600 * 1000).toISOString(),
      temperatureC: baseTemp,
      windSpeedKts: baseWind,
      windGustKts: baseGust,
      windDirectionDeg: fallbackCurrent?.windDirectionDeg ?? 0,
      precipitationMmHr: basePrecip,
      visibilityKm: baseVis,
      conditions: baseCond,
      advisoryLevel: baseAdv,
    }));

    return {
      airport: airportCode,
      origin: fallbackCurrent?.origin ?? 'simulated',
      provenance: fallbackCurrent ? 'stored-observation' : 'simulated-fallback',
      fetchedAt: new Date().toISOString(),
      hourly,
    };
  } finally {
    clearTimeout(timeout);
  }
}
