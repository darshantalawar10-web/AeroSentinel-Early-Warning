import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { WeatherCurrentQuery, WeatherForecastQuery, WeatherRisksQuery } from './weather.schema.js';
import {
  getCurrentWeatherService,
  getWeatherForecastService,
  getWeatherRisksService,
} from './weather.service.js';

export const getCurrentWeatherHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as WeatherCurrentQuery;
  const requestStartedAt = new Date().toISOString();
  if (query.live) {
    res.setHeader('X-Data-Origin', 'unavailable');
    res.setHeader('X-Data-Source', 'Open-Meteo');
    res.setHeader('X-Data-Fetched-At', requestStartedAt);
  }
  const observations = await getCurrentWeatherService(query);

  const origins = [...new Set(observations.map((observation) => observation.origin))];
  const provenance = [...new Set(observations.map((observation) => observation.provenance))];
  res.setHeader('X-Data-Origin', origins.length === 0 ? 'empty' : origins.length === 1 ? origins[0] : 'mixed');
  if (query.live) {
    res.setHeader('X-Data-Source', 'Open-Meteo');
    res.setHeader(
      'X-Data-Fetched-At',
      observations.find((observation) => observation.fetchedAt)?.fetchedAt ?? requestStartedAt
    );
  }
  res.setHeader(
    'X-Data-Provenance',
    provenance.length === 0 ? 'empty' : provenance.length === 1 ? provenance[0] : 'mixed'
  );
  res.status(200).json(observations);
});

export const getWeatherForecastHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as WeatherForecastQuery;
  const forecast = await getWeatherForecastService(query);

  res.setHeader('X-Data-Origin', forecast.origin);
  res.setHeader('X-Data-Provenance', forecast.provenance);
  res.status(200).json(forecast);
});

export const getWeatherRisksHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as WeatherRisksQuery;
  const weatherRisks = await getWeatherRisksService(query.airport);
  res.status(200).json(weatherRisks);
});
