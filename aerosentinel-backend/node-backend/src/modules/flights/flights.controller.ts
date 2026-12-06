import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { ListFlightsQuery } from './flights.schema.js';
import {
  getFlightDetailService,
  getFlightRisksService,
  listLiveTelemetryService,
  listFlightsService,
} from './flights.service.js';

export const listLiveTelemetryHandler = asyncHandler(async (_req: Request, res: Response) => {
  const result = await listLiveTelemetryService();
  res.setHeader('X-Data-Origin', result.status);
  res.setHeader('X-Data-Source', result.source);
  if (result.fetchedAt) {
    res.setHeader('X-Data-Fetched-At', result.fetchedAt);
  }
  res.status(200).json(result);
});

export const listFlightsHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListFlightsQuery;
  const result = await listFlightsService(query);

  res.setHeader('X-Total-Count', String(result.total));
  res.setHeader('X-Data-Origin', result.dataOrigin);
  res.status(200).json(result.items);
});

export const getFlightDetailHandler = asyncHandler(async (req: Request, res: Response) => {
  const flight = await getFlightDetailService(String(req.params.id));
  res.status(200).json(flight);
});

export const getFlightRisksHandler = asyncHandler(async (req: Request, res: Response) => {
  const risks = await getFlightRisksService(String(req.params.id));
  res.status(200).json(risks);
});
