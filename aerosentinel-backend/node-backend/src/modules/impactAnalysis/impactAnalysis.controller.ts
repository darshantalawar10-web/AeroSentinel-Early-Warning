import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { ListImpactTriggersQuery } from './impactAnalysis.schema.js';
import {
  getImpactAnalysisByTriggerService,
  listImpactAnalysisTriggersService,
} from './impactAnalysis.service.js';

export const listImpactTriggersHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListImpactTriggersQuery;
  const result = await listImpactAnalysisTriggersService(query.airport);
  res.status(200).json(result);
});

export const getImpactAnalysisByTriggerHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await getImpactAnalysisByTriggerService(String(req.params.id));
  res.status(200).json(result);
});
