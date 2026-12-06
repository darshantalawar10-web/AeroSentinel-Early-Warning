import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { PredictDelayBody, PredictRiskBody } from './ai.schema.js';
import {
  getMlHealthService,
  predictDelayService,
  predictRiskService,
} from './ai.service.js';

export const predictDelayHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as PredictDelayBody;
  const result = await predictDelayService(body);
  res.status(200).json(result);
});

export const predictRiskHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as PredictRiskBody;
  const result = await predictRiskService(body);
  res.status(200).json(result);
});

export const mlHealthHandler = asyncHandler(async (_req: Request, res: Response) => {
  const result = await getMlHealthService();
  res.status(200).json(result);
});
