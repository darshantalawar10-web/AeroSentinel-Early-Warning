import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { DashboardQuery } from './dashboard.schema.js';
import { getAnalyticsService, getDashboardOverviewService } from './dashboard.service.js';

export const getDashboardOverviewHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as DashboardQuery;
  const overview = await getDashboardOverviewService(query);
  res.status(200).json(overview);
});

export const getAnalyticsHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as DashboardQuery;
  const analytics = await getAnalyticsService(query);
  res.status(200).json(analytics);
});
