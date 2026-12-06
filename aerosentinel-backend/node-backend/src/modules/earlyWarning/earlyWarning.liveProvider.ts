import { prisma } from '../../config/prisma.js';
import { fetchOpenMeteoForecast } from '../../services/external/openMeteo.adapter.js';
import {
  fetchOpenSkyTelemetry,
  matchOpenSkyCallsign,
} from '../../services/external/opensky.adapter.js';
import type {
  CandidateWeatherInputs,
  EarlyWarningCandidateFlight,
  InputProvenance,
} from './earlyWarning.types.js';

function computeHaversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export interface LiveProviderBatch {
  dataStatus: 'ok' | 'insufficient_data' | 'unavailable';
  statusMessage: string;
  providerSources: {
    schedules: string;
    weather: string;
    telemetry: string;
    weatherFetchedAt: string | null;
    telemetryFetchedAt: string | null;
  };
  flights: EarlyWarningCandidateFlight[];
}

export async function getLiveUpcomingFlights(params: {
  predictionWindowMin: number;
  airport?: string;
  now?: Date;
  externalFetchImpl?: typeof fetch;
}): Promise<LiveProviderBatch> {
  const now = params.now ?? new Date();
  const windowEnd = new Date(now.getTime() + params.predictionWindowMin * 60 * 1000);
  const airportFilter =
    params.airport && params.airport !== 'ALL' ? params.airport.trim().toUpperCase() : undefined;

  let verifiedFlights: Array<{
    id: string;
    flightNumber: string;
    airline: string;
    originCode: string;
    destinationCode: string;
    scheduledDeparture: Date;
    scheduledArrival: Date;
    status: string;
    route: unknown;
    dataOrigin: string;
  }> = [];

  try {
    verifiedFlights = await prisma.flight.findMany({
      where: {
        status: { in: ['scheduled', 'delayed'] },
        scheduledDeparture: {
          gt: now,
          lte: windowEnd,
        },
        ...(airportFilter
          ? { OR: [{ originCode: airportFilter }, { destinationCode: airportFilter }] }
          : {}),
      },
      orderBy: { scheduledDeparture: 'asc' },
      take: 15,
    });
  } catch (err) {
    return {
      dataStatus: 'unavailable',
      statusMessage: `Unable to query verified flight schedules: ${err instanceof Error ? err.message : String(err)}`,
      providerSources: {
        schedules: 'PostgreSQL Flights (unavailable)',
        weather: 'Open-Meteo (not queried)',
        telemetry: 'OpenSky Network (not queried)',
        weatherFetchedAt: null,
        telemetryFetchedAt: null,
      },
      flights: [],
    };
  }

  if (verifiedFlights.length === 0) {
    return {
      dataStatus: 'insufficient_data',
      statusMessage:
        'No verified upcoming flights found in PostgreSQL within the configured prediction window. OpenSky telemetry is not substituted for confirmed schedules.',
      providerSources: {
        schedules: 'PostgreSQL Flights (0 upcoming in window)',
        weather: 'Open-Meteo (standby)',
        telemetry: 'OpenSky Network (standby)',
        weatherFetchedAt: null,
        telemetryFetchedAt: null,
      },
      flights: [],
    };
  }

  const externalFetch = params.externalFetchImpl ?? fetch;
  const openSkySnapshot = await fetchOpenSkyTelemetry(externalFetch).catch(() => null);

  const uniqueOrigins = [...new Set(verifiedFlights.map((f) => f.originCode))];
  const uniqueCodes = [
    ...new Set([
      ...uniqueOrigins,
      ...verifiedFlights.map((f) => f.destinationCode),
    ]),
  ];

  const airports = await prisma.airport
    .findMany({
      where: { code: { in: uniqueCodes } },
      select: { code: true, lat: true, lng: true },
    })
    .catch(() => []);
  const airportMap = new Map(airports.map((a) => [a.code, a]));

  const weatherByOrigin = new Map<
    string,
    {
      weather: CandidateWeatherInputs;
      provenance: InputProvenance;
      fetchedAt: string | null;
      status: string;
    }
  >();

  let latestWeatherFetchedAt: string | null = null;
  let weatherProviderLabel = 'Open-Meteo (unavailable)';

  await Promise.all(
    uniqueOrigins.map(async (originCode) => {
      const ap = airportMap.get(originCode);
      if (!ap) return;

      const forecast = await fetchOpenMeteoForecast(
        {
          airportCode: originCode,
          lat: ap.lat,
          lng: ap.lng,
          hours: 1,
        },
        externalFetch
      ).catch(() => null);

      const point = forecast?.hourly[0];
      if (forecast && point && (forecast.origin === 'real' || forecast.origin === 'cached')) {
        const prov: InputProvenance = forecast.origin === 'real' ? 'live' : 'cached';
        latestWeatherFetchedAt = forecast.fetchedAt;
        weatherProviderLabel =
          forecast.origin === 'real' ? 'Open-Meteo (live)' : 'Open-Meteo (cached)';

        weatherByOrigin.set(originCode, {
          provenance: prov,
          fetchedAt: forecast.fetchedAt,
          status: forecast.provenance,
          weather: {
            weatherSeverity: point.advisoryLevel,
            weatherDesc: point.conditions,
            visibilityMeters: Math.round(point.visibilityKm * 1000),
            windSpeedKmh: Number((point.windSpeedKts * 1.852).toFixed(2)),
            precipMm: point.precipitationMmHr,
            humidityPct: 70,
            pressureHpa: 1012,
            cloudCoverPct: point.advisoryLevel === 'normal' ? 20 : 75,
          },
        });
      }
    })
  );

  const candidates: EarlyWarningCandidateFlight[] = await Promise.all(
    verifiedFlights.map(async (flight) => {
      const originWx = weatherByOrigin.get(flight.originCode);
      const liveState = openSkySnapshot
        ? matchOpenSkyCallsign(openSkySnapshot, flight.flightNumber)
        : undefined;

      const origAp = airportMap.get(flight.originCode);
      const destAp = airportMap.get(flight.destinationCode);
      let distanceKm = 1200;
      if (origAp && destAp) {
        distanceKm = computeHaversineKm(origAp.lat, origAp.lng, destAp.lat, destAp.lng);
      } else if (Array.isArray(flight.route) && flight.route.length >= 2) {
        const first = flight.route[0] as [number, number];
        const last = flight.route[flight.route.length - 1] as [number, number];
        if (Array.isArray(first) && Array.isArray(last)) {
          distanceKm = computeHaversineKm(first[0], first[1], last[0], last[1]);
        }
      }

      const [originDailyFlights, routeFrequency] = await Promise.all([
        prisma.flight.count({ where: { originCode: flight.originCode } }).catch(() => 20),
        prisma.flight
          .count({
            where: { originCode: flight.originCode, destinationCode: flight.destinationCode },
          })
          .catch(() => 10),
      ]);

      const inputProvenance: InputProvenance =
        originWx?.provenance ??
        (openSkySnapshot?.origin === 'real'
          ? 'live'
          : openSkySnapshot?.origin === 'cached'
            ? 'cached'
            : 'unavailable');

      return {
        flightId: flight.id,
        flightNumber: flight.flightNumber,
        airline: liveState?.callsign || flight.airline,
        origin: flight.originCode,
        destination: flight.destinationCode,
        scheduledDeparture: flight.scheduledDeparture.toISOString(),
        scheduledArrival: flight.scheduledArrival.toISOString(),
        status: flight.status === 'delayed' ? 'delayed' : 'scheduled',
        inputProvenance,
        providerStatus: originWx?.status ?? openSkySnapshot?.origin ?? 'unavailable',
        providerFetchedAt: originWx?.fetchedAt ?? openSkySnapshot?.fetchedAt ?? null,
        weather: originWx?.weather ?? {
          weatherSeverity: 'normal',
          visibilityMeters: 10000,
          windSpeedKmh: 12,
          precipMm: 0,
          humidityPct: 65,
          pressureHpa: 1013,
          cloudCoverPct: 25,
        },
        gateOverlapMinutes: 0,
        holdingFlights: 0,
        distanceKm,
        originDailyFlights: Math.max(1, originDailyFlights),
        routeFrequency: Math.max(1, routeFrequency),
      };
    })
  );

  return {
    dataStatus: 'ok',
    statusMessage: `Evaluated ${candidates.length} verified upcoming flight(s) from PostgreSQL.`,
    providerSources: {
      schedules: `PostgreSQL Flights (${candidates.length} upcoming)`,
      weather: weatherProviderLabel,
      telemetry: openSkySnapshot
        ? `OpenSky Network (${openSkySnapshot.origin})`
        : 'OpenSky Network (unavailable)',
      weatherFetchedAt: latestWeatherFetchedAt,
      telemetryFetchedAt: openSkySnapshot?.fetchedAt ?? null,
    },
    flights: candidates,
  };
}
