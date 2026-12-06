import {
  fetchOpenSkyTelemetry,
  matchOpenSkyCallsign,
  type OpenSkySnapshot,
} from '../../services/external/opensky.adapter.js';
import { toFlightDto, toRiskEventDto } from '../../utils/dtoMappers.js';
import { AppError } from '../../utils/errors.js';
import type { ListFlightsQuery } from './flights.schema.js';
import { findFlightByIdOrNumber, findFlights, findRisksForFlight } from './flights.repository.js';

export async function listFlightsService(query: ListFlightsQuery) {
  const { rows, total } = await findFlights(query);

  let snapshot: OpenSkySnapshot | null = null;
  let overallOrigin: 'real' | 'cached' | 'simulated' | 'unavailable' = 'simulated';

  if (query.includeLive) {
    snapshot = await fetchOpenSkyTelemetry();
  }

  const items = rows.map((row) => {
    if (snapshot && (snapshot.origin === 'real' || snapshot.origin === 'cached')) {
      const liveState = matchOpenSkyCallsign(snapshot, row.flightNumber);
      if (liveState) {
        overallOrigin = snapshot.origin;
        return toFlightDto(row, {
          altitudeFt: liveState.altitudeFt,
          speedKts: liveState.speedKts,
          dataOrigin: snapshot.origin,
        });
      }
    }
    return toFlightDto(row);
  });

  return {
    items,
    total,
    dataOrigin: overallOrigin,
  };
}

export async function listLiveTelemetryService() {
  const snapshot = await fetchOpenSkyTelemetry();
  const status =
    snapshot.origin === 'unavailable'
      ? 'unavailable'
      : snapshot.origin === 'cached'
        ? 'cached'
        : snapshot.telemetryRecords.length === 0
          ? 'empty'
        : 'live';

  return {
    status,
    source: 'OpenSky Network',
    fetchedAt: snapshot.fetchedAt,
    records: snapshot.telemetryRecords,
    ...(status === 'unavailable'
      ? { message: 'OpenSky live telemetry is temporarily unavailable.' }
      : {}),
  };
}

export async function getFlightDetailService(idOrNumber: string) {
  const flight = await findFlightByIdOrNumber(idOrNumber);
  if (!flight) {
    throw new AppError(404, 'FLIGHT_NOT_FOUND', `Flight "${idOrNumber}" was not found.`);
  }
  return toFlightDto(flight);
}

export async function getFlightRisksService(idOrNumber: string) {
  const flight = await findFlightByIdOrNumber(idOrNumber);
  if (!flight) {
    throw new AppError(404, 'FLIGHT_NOT_FOUND', `Flight "${idOrNumber}" was not found.`);
  }

  const risks = await findRisksForFlight(flight.id);
  return risks.map(toRiskEventDto);
}
