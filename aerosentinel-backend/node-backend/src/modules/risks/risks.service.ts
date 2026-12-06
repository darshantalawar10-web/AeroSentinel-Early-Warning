import { fetchOpenMeteoForecast } from '../../services/external/openMeteo.adapter.js';
import type {
  WeatherOrigin,
  WeatherProvenance,
} from '../../services/external/openMeteo.adapter.js';
import { emitToAirportRooms } from '../../sockets/socket.server.js';
import { toRiskEventDto } from '../../utils/dtoMappers.js';
import { AppError } from '../../utils/errors.js';
import { analyzeGateOverlaps } from '../gates/gates.conflict.js';
import { computeExplainableRiskScore } from './riskScoring.engine.js';
import {
  acknowledgeRiskInDb,
  findRiskById,
  findRisks,
  getAirportRiskEvaluationInputs,
} from './risks.repository.js';
import type { AcknowledgeRiskBody, EvaluateRiskBody, ListRisksQuery } from './risks.schema.js';

export async function listRisksService(query: ListRisksQuery) {
  const rows = await findRisks(query);
  return rows.map(toRiskEventDto);
}

export async function getRiskDetailService(id: string) {
  const risk = await findRiskById(id);
  if (!risk) {
    throw new AppError(404, 'RISK_NOT_FOUND', `Risk "${id}" was not found.`);
  }
  return toRiskEventDto(risk);
}

export async function acknowledgeRiskService(
  routeRiskId: string,
  body: AcknowledgeRiskBody,
  user: { id?: string; name: string }
) {
  if (body.id && body.id !== routeRiskId) {
    throw new AppError(
      400,
      'RISK_ID_MISMATCH',
      `Route riskId "${routeRiskId}" does not match body id "${body.id}".`
    );
  }

  const updated = await acknowledgeRiskInDb({
    riskId: routeRiskId,
    userId: user.id,
    operatorName: body.operator ?? user.name,
    note: body.note,
    resolve: Boolean(body.resolve),
  });

  const dto = toRiskEventDto(updated);
  const latestAudit = dto.auditTrail[dto.auditTrail.length - 1];

  emitToAirportRooms(dto.airport, 'risk:acknowledged', {
    id: dto.id,
    status: dto.status,
    acknowledgedBy: dto.acknowledgedBy ?? body.operator ?? user.name,
    acknowledgedAt: dto.acknowledgedAt ?? new Date().toISOString(),
    ...(latestAudit ? { auditEntry: latestAudit } : {}),
  });

  emitToAirportRooms(dto.airport, 'risk:updated', {
    risk: {
      id: dto.id,
      score: dto.score,
      probability: dto.probability,
      severity: dto.severity,
      status: dto.status,
      airport: dto.airport,
    },
  });

  return dto;
}

export async function evaluateHubRiskService(body: EvaluateRiskBody) {
  const { airport, weather, gates, flights, openSignals } =
    await getAirportRiskEvaluationInputs(body.airport);

  if (!airport) {
    throw new AppError(
      400,
      'INVALID_AIRPORT',
      `Airport code "${body.airport}" is not a configured AeroSentinel hub.`
    );
  }

  let weatherAdvisoryLevel = body.weatherAdvisoryLevel ?? weather?.advisoryLevel ?? 'normal';
  let windGustKts = body.windGustKts ?? weather?.windGustKts ?? weather?.windSpeedKts;
  let temperatureC = weather?.temperature;
  let windSpeedKts = weather?.windSpeedKts;
  let visibilityKm = body.visibilityKm ?? weather?.visibilityKm;
  let precipitationMmHr = weather?.precipitationMmHr;
  let weatherOrigin: WeatherOrigin = weather?.dataOrigin ?? 'simulated';
  let weatherProvenance: WeatherProvenance = weather
    ? 'stored-observation'
    : 'simulated-fallback';
  let weatherObservedAt = weather?.fetchedAt.toISOString() ?? null;
  let weatherFetchedAt = weather?.fetchedAt.toISOString() ?? null;

  if (body.useLiveWeather) {
    const forecast = await fetchOpenMeteoForecast({
      airportCode: airport.code,
      lat: airport.lat,
      lng: airport.lng,
      hours: 1,
      fallbackCurrent: weather
        ? {
            temperature: weather.temperature,
            windSpeedKts: weather.windSpeedKts,
            windGustKts: weather.windGustKts,
            windDirectionDeg: weather.windDirectionDeg,
            precipitationMmHr: weather.precipitationMmHr,
            visibilityKm: weather.visibilityKm,
            conditions: weather.conditions,
            advisoryLevel: weather.advisoryLevel,
            origin: weather.dataOrigin,
            observedAt: weather.fetchedAt.toISOString(),
          }
        : undefined,
    });
    const point = forecast.hourly[0];

    weatherOrigin = forecast.origin;
    weatherProvenance = forecast.provenance;
    weatherObservedAt = point?.time ?? weatherObservedAt;
    weatherFetchedAt = forecast.fetchedAt;
    if (point) {
      weatherAdvisoryLevel = point.advisoryLevel;
      windGustKts = point.windGustKts;
      temperatureC = point.temperatureC;
      windSpeedKts = point.windSpeedKts;
      visibilityKm = point.visibilityKm;
      precipitationMmHr = point.precipitationMmHr;
    }
  }

  let detectedConflicts = 0;
  let maxOverlapMinutes = 0;
  for (const gate of gates) {
    const analysis = analyzeGateOverlaps(gate.assignments);
    if (gate.hasConflict || analysis.conflictingAssignmentIds.size > 0) {
      detectedConflicts += 1;
      maxOverlapMinutes = Math.max(maxOverlapMinutes, analysis.overlapMinutes);
    }
  }

  const delayedFlights = flights.filter(
    (f) => f.status === 'delayed' || f.status === 'diverted' || f.delayMinutes >= 15
  );
  const maxDelayMinutes = delayedFlights.reduce(
    (max, f) => Math.max(max, f.delayMinutes),
    0
  );

  const assessment = computeExplainableRiskScore({
    weatherAdvisoryLevel,
    windGustKts,
    visibilityKm,
    gateConflictCount: body.gateConflictCount ?? detectedConflicts,
    gateOverlapMinutes: body.gateOverlapMinutes ?? maxOverlapMinutes,
    delayedFlightsCount: delayedFlights.length,
    totalAirportFlights: flights.length,
    maxFlightDelayMinutes: maxDelayMinutes,
    crewOrTechnicalSignals: body.crewOrTechnicalSignals ?? openSignals,
  });

  return {
    airport: airport.code,
    evaluatedAt: new Date().toISOString(),
    weather: {
      coordinates: [airport.lat, airport.lng] as [number, number],
      observedAt: weatherObservedAt,
      fetchedAt: weatherFetchedAt,
      origin: weatherOrigin,
      provenance: weatherProvenance,
      advisoryLevel: weatherAdvisoryLevel,
      temperatureC,
      windSpeedKts,
      windGustKts,
      visibilityKm,
      precipitationMmHr,
    },
    ...assessment,
  };
}
