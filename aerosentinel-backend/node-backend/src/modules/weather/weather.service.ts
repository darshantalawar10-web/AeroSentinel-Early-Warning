import { fetchOpenMeteoForecast } from '../../services/external/openMeteo.adapter.js';
import { emitToAirportRooms } from '../../sockets/socket.server.js';
import { toRiskEventDto, toWeatherObservationDto } from '../../utils/dtoMappers.js';
import { AppError } from '../../utils/errors.js';
import {
  findLatestObservationForAirport,
  findWeatherAirport,
  findWeatherAirports,
  findWeatherObservations,
  findWeatherRisksFromDb,
} from './weather.repository.js';
import type { WeatherCurrentQuery, WeatherForecastQuery } from './weather.schema.js';

function getWindCardinal(directionDeg: number): string {
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return directions[Math.round(directionDeg / 45) % directions.length];
}

export async function getCurrentWeatherService(query: WeatherCurrentQuery) {
  if (!query.live) {
    const observations = await findWeatherObservations(query.airport);
    return observations.map((row) => toWeatherObservationDto(row));
  }

  const [airports, observations] = await Promise.all([
    findWeatherAirports(query.airport),
    findWeatherObservations(query.airport),
  ]);
  const observationsByAirport = new Map(
    observations.map((observation) => [observation.airportCode, observation])
  );

  const enriched = await Promise.all(
    airports.map(async (airport) => {
      const obs = observationsByAirport.get(airport.code);
      const forecast = await fetchOpenMeteoForecast({
        airportCode: airport.code,
        lat: airport.lat,
        lng: airport.lng,
        hours: 1,
        fallbackCurrent: obs
          ? {
              temperature: obs.temperature,
              windSpeedKts: obs.windSpeedKts,
              windGustKts: obs.windGustKts,
              windDirectionDeg: obs.windDirectionDeg,
              precipitationMmHr: obs.precipitationMmHr,
              visibilityKm: obs.visibilityKm,
              conditions: obs.conditions,
              advisoryLevel: obs.advisoryLevel,
              origin: obs.dataOrigin,
              observedAt: obs.fetchedAt.toISOString(),
            }
          : undefined,
      });

      if (
        query.live &&
        forecast.provenance !== 'open-meteo' &&
        forecast.provenance !== 'open-meteo-cache'
      ) {
        throw new AppError(
          503,
          'OPEN_METEO_UNAVAILABLE',
          'Open-Meteo did not return live or cached provider data.'
        );
      }

      if (forecast.provenance === 'stored-observation' && obs) {
        return toWeatherObservationDto(obs, obs.dataOrigin, 'stored-observation');
      }

      const point = forecast.hourly[0];
      if (!point) {
        return obs ? toWeatherObservationDto(obs) : null;
      }

      const base = obs
        ? toWeatherObservationDto(obs, forecast.origin, forecast.provenance)
        : {
            id: `WX-${airport.code}-FORECAST`,
            type: 'forecast' as const,
            airport: airport.code,
            location: `${airport.city} · ${airport.name}`,
            coords: [airport.lat, airport.lng] as [number, number],
            cellRadiusKm: 0,
            conditions: point.conditions,
            temperature: point.temperatureC,
            wind: {
              speedKts: point.windSpeedKts,
              gustKts: point.windGustKts,
              directionDeg: point.windDirectionDeg,
              cardinal: getWindCardinal(point.windDirectionDeg),
            },
            visibilityKm: point.visibilityKm,
            precipitationMmHr: point.precipitationMmHr,
            advisoryLevel: point.advisoryLevel,
            start: point.time,
            end: new Date(Date.parse(point.time) + 60 * 60 * 1000).toISOString(),
            affectedFlightIds: [],
            linkedRiskIds: [],
            summary:
              forecast.provenance === 'simulated-fallback'
                ? 'Simulated fallback; live weather is unavailable.'
                : `Open-Meteo hourly forecast for ${airport.code}.`,
            origin: forecast.origin,
            provenance: forecast.provenance,
            observedAt: point.time,
            fetchedAt: forecast.fetchedAt,
          };
      const enrichedDto = {
        ...base,
        temperature: point.temperatureC,
        wind: {
          ...base.wind,
          speedKts: point.windSpeedKts,
          gustKts: point.windGustKts,
          directionDeg: point.windDirectionDeg,
          cardinal: getWindCardinal(point.windDirectionDeg),
        },
        visibilityKm: point.visibilityKm,
        precipitationMmHr: point.precipitationMmHr,
        conditions: point.conditions,
        advisoryLevel: point.advisoryLevel,
        type: 'forecast' as const,
        ceilingFt: undefined,
        affectedFlightIds: [],
        linkedRiskIds: [],
        summary:
          forecast.provenance === 'simulated-fallback'
            ? 'Simulated fallback; live weather is unavailable.'
            : `Open-Meteo hourly forecast for ${airport.code}.`,
        start: point.time,
        end: new Date(Date.parse(point.time) + 60 * 60 * 1000).toISOString(),
        observedAt: point.time,
        fetchedAt: forecast.fetchedAt,
      };

      if (enrichedDto.advisoryLevel === 'warning' || enrichedDto.advisoryLevel === 'severe') {
        emitToAirportRooms(enrichedDto.airport, 'weather:warning', {
          observation: {
            id: enrichedDto.id,
            airport: enrichedDto.airport,
            advisoryLevel: enrichedDto.advisoryLevel,
            conditions: enrichedDto.conditions,
          },
          source: forecast.origin,
        });
      }

      return enrichedDto;
    })
  );

  return enriched.filter((observation) => observation !== null);
}

export async function getWeatherForecastService(query: WeatherForecastQuery) {
  const airport = await findWeatherAirport(query.airport);
  if (!airport) {
    throw new AppError(
      400,
      'INVALID_AIRPORT',
      `Airport code "${query.airport}" is not a configured AeroSentinel hub.`
    );
  }

  const latestObs = await findLatestObservationForAirport(airport.code);

  return fetchOpenMeteoForecast({
    airportCode: airport.code,
    lat: airport.lat,
    lng: airport.lng,
    hours: query.hours,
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
  });
}

export async function getWeatherRisksService(airport?: string) {
  const [risks, observations] = await Promise.all([
    findWeatherRisksFromDb(airport),
    findWeatherObservations(airport),
  ]);

  const obsByRiskId = new Map<string, ReturnType<typeof toWeatherObservationDto>[]>();
  for (const obs of observations) {
    const dto = toWeatherObservationDto(obs);
    for (const riskId of obs.linkedRiskIds) {
      const list = obsByRiskId.get(riskId) ?? [];
      list.push(dto);
      obsByRiskId.set(riskId, list);
    }
  }

  return risks.map((risk) => ({
    ...toRiskEventDto(risk),
    linkedWeather: obsByRiskId.get(risk.id) ?? [],
  }));
}
