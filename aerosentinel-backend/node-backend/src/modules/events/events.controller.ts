import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { CorrelationGraphQuery, ListEventsQuery } from './events.schema.js';
import { getCorrelationGraphService, listEventsService } from './events.service.js';

export const listEventsHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListEventsQuery;
  const events = await listEventsService(query);
  res.status(200).json(events);
});

export const getCorrelationGraphHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as CorrelationGraphQuery;
  const graph = await getCorrelationGraphService(query);
  res.status(200).json(graph);
});
