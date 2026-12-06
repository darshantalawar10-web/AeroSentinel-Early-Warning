import type { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { fetchOpenMeteoForecast } from '../../services/external/openMeteo.adapter.js';
import {
  fetchOpenSkyTelemetry,
  matchOpenSkyCallsign,
} from '../../services/external/opensky.adapter.js';
import { emitToAirportRooms } from '../../sockets/socket.server.js';
import { logger } from '../../utils/logger.js';
import {
  parseDelayPredictionResponse,
  parseRiskPredictionResponse,
} from './ai.adapter.js';
import {
  predictDelayRuleFallback,
  predictRiskRuleFallback,
  type DelayPredictionResult,
  type RiskPredictionResult,
} from './ai.fallback.js';
import type { PredictDelayBody, PredictRiskBody } from './ai.schema.js';

export interface AiServiceDeps {
  fetchImpl?: typeof fetch;
  externalFetchImpl?: typeof fetch;
  enableLiveEnrichment?: boolean;
  inputProvenance?: 'simulated' | 'live' | 'cached' | 'unavailable';
}

interface LiveMeteoCurrentSnapshot {
  visibilityMeters?: number;
  windSpeedKmh?: number;
  pressureHpa?: number;
  precipMm?: number;
  humidityPct?: number;
  cloudCoverPct?: number;
  weatherCode?: number;
}

const currentMeteoCache = new Map<
  string,
  { expiresAt: number; data: LiveMeteoCurrentSnapshot }
>();

function computeHaversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(r * c);
}

async function fetchLiveOpenMeteoCurrent(
  airportCode: string,
  lat: number,
  lng: number,
  fetchImpl: typeof fetch
): Promise<LiveMeteoCurrentSnapshot | null> {
  const now = Date.now();
  const cached = currentMeteoCache.get(airportCode);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1200);
  try {
    const url = `${env.OPEN_METEO_BASE_URL}/forecast?latitude=${lat}&longitude=${lng}&current=weather_code,relative_humidity_2m,surface_pressure,cloud_cover,visibility,wind_speed_10m,precipitation&timezone=UTC`;
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const json = (await response.json()) as {
      current?: {
        weather_code?: number;
        relative_humidity_2m?: number;
        surface_pressure?: number;
        cloud_cover?: number;
        visibility?: number;
        wind_speed_10m?: number;
        precipitation?: number;
      };
    };
    const cur = json.current;
    if (!cur) return null;

    const data: LiveMeteoCurrentSnapshot = {
      ...(typeof cur.visibility === 'number' && Number.isFinite(cur.visibility)
        ? { visibilityMeters: cur.visibility }
        : {}),
      ...(typeof cur.wind_speed_10m === 'number' && Number.isFinite(cur.wind_speed_10m)
        ? { windSpeedKmh: cur.wind_speed_10m }
        : {}),
      ...(typeof cur.surface_pressure === 'number' && Number.isFinite(cur.surface_pressure)
        ? { pressureHpa: cur.surface_pressure }
        : {}),
      ...(typeof cur.precipitation === 'number' && Number.isFinite(cur.precipitation)
        ? { precipMm: cur.precipitation }
        : {}),
      ...(typeof cur.relative_humidity_2m === 'number' && Number.isFinite(cur.relative_humidity_2m)
        ? { humidityPct: cur.relative_humidity_2m }
        : {}),
      ...(typeof cur.cloud_cover === 'number' && Number.isFinite(cur.cloud_cover)
        ? { cloudCoverPct: cur.cloud_cover }
        : {}),
      ...(typeof cur.weather_code === 'number' && Number.isFinite(cur.weather_code)
        ? { weatherCode: Math.round(cur.weather_code) }
        : {}),
    };

    currentMeteoCache.set(airportCode, {
      expiresAt: now + env.WEATHER_CACHE_TTL_SEC * 1000,
      data,
    });
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveAirportWeatherEnrichment(
  airportCode: string,
  externalFetch: typeof fetch
): Promise<Record<string, unknown>> {
  try {
    const findAirport = prisma.airport?.findUnique;
    if (typeof findAirport !== 'function') return {};

    const airport = await findAirport({
      where: { code: airportCode.toUpperCase() },
      select: { code: true, lat: true, lng: true },
    });
    if (!airport) return {};

    const latestObs =
      typeof prisma.weatherObservation?.findFirst === 'function'
        ? await prisma.weatherObservation
            .findFirst({
              where: { airportCode: airport.code },
              orderBy: { fetchedAt: 'desc' },
            })
            .catch(() => null)
        : null;

    const liveCurrent = await fetchLiveOpenMeteoCurrent(
      airport.code,
      airport.lat,
      airport.lng,
      externalFetch
    );

    if (liveCurrent) {
      return {
        ...(liveCurrent.visibilityMeters !== undefined
          ? { visibility: liveCurrent.visibilityMeters, visibilityUnit: 'm' as const }
          : {}),
        ...(liveCurrent.windSpeedKmh !== undefined
          ? { windSpeed: liveCurrent.windSpeedKmh, windSpeedUnit: 'kmh' as const }
          : {}),
        ...(liveCurrent.pressureHpa !== undefined
          ? { pressure: liveCurrent.pressureHpa, pressureUnit: 'hpa' as const }
          : {}),
        ...(liveCurrent.precipMm !== undefined
          ? { precipitation: liveCurrent.precipMm, precipUnit: 'mm' as const }
          : {}),
        ...(liveCurrent.humidityPct !== undefined ? { humidityPct: liveCurrent.humidityPct } : {}),
        ...(liveCurrent.cloudCoverPct !== undefined
          ? { cloudCoverPct: liveCurrent.cloudCoverPct }
          : {}),
        ...(liveCurrent.weatherCode !== undefined ? { weatherCode: liveCurrent.weatherCode } : {}),
      };
    }

    const forecast = await fetchOpenMeteoForecast(
      {
        airportCode: airport.code,
        lat: airport.lat,
        lng: airport.lng,
        hours: 1,
        fallbackCurrent: latestObs
          ? {
              temperature: latestObs.temperature,
              windSpeedKts: latestObs.windSpeedKts,
              windGustKts: latestObs.windGustKts,
              windDirectionDeg: latestObs.windDirectionDeg,
              precipitationMmHr: latestObs.precipitationMmHr,
              visibilityKm: latestObs.visibilityKm,
              conditions: latestObs.conditions,
              advisoryLevel: latestObs.advisoryLevel,
              origin: latestObs.dataOrigin,
              observedAt: latestObs.fetchedAt.toISOString(),
            }
          : undefined,
      },
      externalFetch
    );

    const point = forecast.hourly[0];
    if (!point || (forecast.origin !== 'real' && forecast.origin !== 'cached')) {
      return {};
    }

    return {
      visibility: Math.round(point.visibilityKm * 1000),
      visibilityUnit: 'm' as const,
      windSpeed: point.windSpeedKts,
      windSpeedUnit: 'kts' as const,
      precipitation: point.precipitationMmHr,
      precipUnit: 'mm' as const,
      weatherDesc: point.conditions,
    };
  } catch (err) {
    logger.warn('Weather enrichment skipped for AI prediction', {
      airport: airportCode,
      error: err instanceof Error ? err.message : String(err),
    });
    return {};
  }
}

async function enrichDelayPayload(
  body: PredictDelayBody,
  externalFetch: typeof fetch
): Promise<PredictDelayBody> {
  try {
    const flight = body.flightId
      ? await prisma.flight
          ?.findUnique({ where: { id: body.flightId } })
          .catch(() => null)
      : null;

    const originCode = (body.origin ?? flight?.originCode ?? body.airport).toUpperCase();
    const destinationCode = (body.destination ?? flight?.destinationCode)?.toUpperCase();

    const [weatherPatch, openSkySnapshot, originAirport, destAirport, originDailyCount, routeCount] =
      await Promise.all([
        resolveAirportWeatherEnrichment(originCode, externalFetch),
        fetchOpenSkyTelemetry(externalFetch).catch(() => null),
        typeof prisma.airport?.findUnique === 'function'
          ? prisma.airport
              .findUnique({ where: { code: originCode }, select: { lat: true, lng: true } })
              .catch(() => null)
          : Promise.resolve(null),
        destinationCode && typeof prisma.airport?.findUnique === 'function'
          ? prisma.airport
              .findUnique({ where: { code: destinationCode }, select: { lat: true, lng: true } })
              .catch(() => null)
          : Promise.resolve(null),
        typeof prisma.flight?.count === 'function'
          ? prisma.flight.count({ where: { originCode } }).catch(() => 0)
          : Promise.resolve(0),
        destinationCode && typeof prisma.flight?.count === 'function'
          ? prisma.flight.count({ where: { originCode, destinationCode } }).catch(() => 0)
          : Promise.resolve(0),
      ]);

    const callsignLookup = flight?.flightNumber ?? body.flightId;
    const liveState =
      openSkySnapshot && callsignLookup
        ? matchOpenSkyCallsign(openSkySnapshot, callsignLookup)
        : undefined;

    let distanceKm = body.distanceKm;
    if (distanceKm === undefined && body.distance === undefined) {
      if (originAirport && destAirport) {
        distanceKm = computeHaversineKm(
          originAirport.lat,
          originAirport.lng,
          destAirport.lat,
          destAirport.lng
        );
      } else if (Array.isArray(flight?.route) && flight.route.length >= 2) {
        const first = flight.route[0] as [number, number];
        const last = flight.route[flight.route.length - 1] as [number, number];
        if (Array.isArray(first) && Array.isArray(last)) {
          distanceKm = computeHaversineKm(first[0], first[1], last[0], last[1]);
        }
      }
    }

    let scheduledDurationMin = body.scheduledDurationMin;
    let arrHour = body.arrHour;
    let month = body.month;
    let dayOfWeek = body.dayOfWeek;
    let isWeekend = body.isWeekend;

    if (flight?.scheduledDeparture && flight?.scheduledArrival) {
      const depMs = flight.scheduledDeparture.getTime();
      const arrMs = flight.scheduledArrival.getTime();
      if (scheduledDurationMin === undefined && arrMs > depMs) {
        scheduledDurationMin = Math.max(15, Math.round((arrMs - depMs) / 60000));
      }
      if (arrHour === undefined) {
        arrHour = flight.scheduledArrival.getUTCHours();
      }
      if (month === undefined) {
        month = flight.scheduledDeparture.getUTCMonth() + 1;
      }
      if (dayOfWeek === undefined) {
        const jsDay = flight.scheduledDeparture.getUTCDay();
        dayOfWeek = (jsDay + 6) % 7; // Monday=0..Sunday=6
      }
      if (isWeekend === undefined && dayOfWeek !== undefined) {
        isWeekend = dayOfWeek >= 5 ? 1 : 0;
      }
    }

    let liveDepartureDelayMinutes = body.liveDepartureDelayMinutes;
    if (
      liveDepartureDelayMinutes === undefined &&
      liveState?.onGround === true &&
      flight?.scheduledDeparture &&
      Date.now() > flight.scheduledDeparture.getTime()
    ) {
      liveDepartureDelayMinutes = Math.min(
        1440,
        Math.max(0, Math.round((Date.now() - flight.scheduledDeparture.getTime()) / 60000))
      );
    }

    const airline =
      body.airline ??
      (liveState?.callsign ||
        (flight?.airline && flight.airline !== 'AeroSentinel Air' ? flight.airline : undefined));

    return {
      ...weatherPatch,
      ...body,
      origin: body.origin ?? originCode,
      ...(destinationCode ? { destination: destinationCode } : {}),
      ...(airline ? { airline } : {}),
      ...(distanceKm !== undefined ? { distanceKm } : {}),
      ...(scheduledDurationMin !== undefined ? { scheduledDurationMin } : {}),
      ...(arrHour !== undefined ? { arrHour } : {}),
      ...(month !== undefined ? { month } : {}),
      ...(dayOfWeek !== undefined ? { dayOfWeek } : {}),
      ...(isWeekend !== undefined ? { isWeekend } : {}),
      ...(body.originDailyFlights === undefined && originDailyCount > 0
        ? { originDailyFlights: originDailyCount }
        : {}),
      ...(body.routeFrequency === undefined && routeCount > 0
        ? { routeFrequency: routeCount }
        : {}),
      ...(liveDepartureDelayMinutes !== undefined ? { liveDepartureDelayMinutes } : {}),
    };
  } catch (err) {
    logger.warn('Delay payload enrichment failed; proceeding with caller payload', {
      error: err instanceof Error ? err.message : String(err),
    });
    return body;
  }
}

async function enrichRiskPayload(
  body: PredictRiskBody,
  externalFetch: typeof fetch
): Promise<PredictRiskBody> {
  try {
    const originCode = (body.origin ?? body.airport).toUpperCase();
    const [weatherPatch, originDailyCount] = await Promise.all([
      resolveAirportWeatherEnrichment(originCode, externalFetch),
      typeof prisma.flight?.count === 'function'
        ? prisma.flight.count({ where: { originCode } }).catch(() => 0)
        : Promise.resolve(0),
    ]);

    return {
      ...weatherPatch,
      ...body,
      origin: body.origin ?? originCode,
      ...(body.originDailyFlights === undefined && originDailyCount > 0
        ? { originDailyFlights: originDailyCount }
        : {}),
    };
  } catch (err) {
    logger.warn('Risk payload enrichment failed; proceeding with caller payload', {
      error: err instanceof Error ? err.message : String(err),
    });
    return body;
  }
}

async function postToMlService<TResponse>(
  path: string,
  payload: unknown,
  parseResponse: (data: unknown) => TResponse,
  fetchImpl: typeof fetch = fetch
): Promise<TResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.ML_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${env.ML_SERVICE_URL}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`ML service HTTP ${response.status}`);
    }

    return parseResponse(await response.json());
  } finally {
    clearTimeout(timeout);
  }
}

export async function predictDelayService(
  body: PredictDelayBody,
  fetchImplOrDeps: typeof fetch | AiServiceDeps = fetch
): Promise<DelayPredictionResult> {
  const deps: AiServiceDeps =
    typeof fetchImplOrDeps === 'function' ? { fetchImpl: fetchImplOrDeps } : fetchImplOrDeps;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const externalFetchImpl = deps.externalFetchImpl ?? fetchImpl;
  const shouldEnrich = deps.enableLiveEnrichment ?? env.NODE_ENV !== 'test';

  const mlPayload = shouldEnrich
    ? await enrichDelayPayload(body, externalFetchImpl)
    : body;

  let result: DelayPredictionResult;

  try {
    result = await postToMlService(
      '/predict-delay',
      mlPayload,
      parseDelayPredictionResponse,
      fetchImpl
    );
  } catch (err) {
    logger.warn('FastAPI ML delay response unavailable or invalid, using deterministic rule-fallback', {
      error: err instanceof Error ? err.message : String(err),
    });
    result = predictDelayRuleFallback(body);
  }

  // Persist prediction audit record in PostgreSQL (Node.js owns all DB writes)
  const linkedFlight = body.flightId
    ? await prisma.flight.findUnique({ where: { id: body.flightId }, select: { id: true } })
    : null;

  const featuresWithProvenance = deps.inputProvenance
    ? { ...result.featuresUsed, inputProvenance: deps.inputProvenance }
    : result.featuresUsed;

  await prisma.predictionRecord.create({
    data: {
      flightId: linkedFlight?.id ?? null,
      predictionType: 'delay_risk',
      predictedLabel: result.delayClass,
      probability: result.probability,
      predictedValue: result.predictedDelayMinutes,
      featuresUsed: featuresWithProvenance as Prisma.InputJsonValue,
      modelName: result.modelMetadata.name,
      modelVersion: result.modelMetadata.version,
      source: result.modelMetadata.source,
      syntheticTraining: result.modelMetadata.syntheticTraining,
      trainingProvenance: result.modelMetadata.trainingProvenance,
    },
  });

  if (body.flightId) {
    emitToAirportRooms(body.airport, 'flight:delay-predicted', {
      flightId: body.flightId,
      delayMinutes: result.predictedDelayMinutes,
      probability: result.probability,
      modelMetadata: result.modelMetadata,
    });
  }

  return result;
}

export async function predictRiskService(
  body: PredictRiskBody,
  fetchImplOrDeps: typeof fetch | AiServiceDeps = fetch
): Promise<RiskPredictionResult> {
  const deps: AiServiceDeps =
    typeof fetchImplOrDeps === 'function' ? { fetchImpl: fetchImplOrDeps } : fetchImplOrDeps;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const externalFetchImpl = deps.externalFetchImpl ?? fetchImpl;
  const shouldEnrich = deps.enableLiveEnrichment ?? env.NODE_ENV !== 'test';

  const mlPayload = shouldEnrich
    ? await enrichRiskPayload(body, externalFetchImpl)
    : body;

  let result: RiskPredictionResult;

  try {
    result = await postToMlService(
      '/predict-risk',
      mlPayload,
      parseRiskPredictionResponse,
      fetchImpl
    );
  } catch (err) {
    logger.warn('FastAPI ML risk response unavailable or invalid, using deterministic rule-fallback', {
      error: err instanceof Error ? err.message : String(err),
    });
    result = predictRiskRuleFallback(body);
  }

  const linkedRisk = body.riskAlertId
    ? await prisma.riskAlert.findUnique({ where: { id: body.riskAlertId }, select: { id: true } })
    : null;

  const riskFeaturesWithProvenance = deps.inputProvenance
    ? { ...result.featuresUsed, inputProvenance: deps.inputProvenance }
    : result.featuresUsed;

  await prisma.predictionRecord.create({
    data: {
      riskAlertId: linkedRisk?.id ?? null,
      predictionType: 'risk_classification',
      predictedLabel: result.predictedSeverity,
      probability: result.probability,
      predictedValue: result.compositeScore,
      featuresUsed: riskFeaturesWithProvenance as Prisma.InputJsonValue,
      modelName: result.modelMetadata.name,
      modelVersion: result.modelMetadata.version,
      source: result.modelMetadata.source,
      syntheticTraining: result.modelMetadata.syntheticTraining,
      trainingProvenance: result.modelMetadata.trainingProvenance,
    },
  });

  if (result.anomalyFlag) {
    emitToAirportRooms(body.airport, 'risk:updated', {
      risk: {
        id: body.riskAlertId ?? `AI-${body.airport}`,
        score: result.compositeScore,
        probability: Math.round(result.probability * 100),
        severity: result.predictedSeverity,
        status: 'open',
        airport: body.airport,
      },
      modelMetadata: result.modelMetadata,
    });
  }

  return result;
}

export async function getMlHealthService(fetchImpl: typeof fetch = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.ML_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${env.ML_SERVICE_URL}/health`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`ML health HTTP ${response.status}`);
    }

    const body = (await response.json()) as { models?: unknown[] };
    return {
      mlService: 'reachable' as const,
      fallbackMode: 'rule-based' as const,
      mlServiceUrl: env.ML_SERVICE_URL,
      models: body.models ?? [],
    };
  } catch (err) {
    return {
      mlService: 'degraded' as const,
      fallbackMode: 'rule-based' as const,
      mlServiceUrl: env.ML_SERVICE_URL,
      error: err instanceof Error ? err.message : 'ML service unreachable',
      models: [
        { name: 'rule-delay-fallback-v1', algorithm: 'DeterministicRule', ready: true },
        { name: 'rule-risk-fallback-v1', algorithm: 'DeterministicRule', ready: true },
      ],
    };
  } finally {
    clearTimeout(timeout);
  }
}
