import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { AcknowledgeRiskBody, EvaluateRiskBody, ListRisksQuery } from './risks.schema.js';
import {
  acknowledgeRiskService,
  evaluateHubRiskService,
  getRiskDetailService,
  listRisksService,
} from './risks.service.js';

export const listRisksHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListRisksQuery;
  const risks = await listRisksService(query);
  res.status(200).json(risks);
});

export const getRiskDetailHandler = asyncHandler(async (req: Request, res: Response) => {
  const risk = await getRiskDetailService(String(req.params.id));
  res.status(200).json(risk);
});

export const acknowledgeRiskHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as AcknowledgeRiskBody;
  const updated = await acknowledgeRiskService(String(req.params.id), body, {
    id: req.user?.id,
    name: req.user?.name ?? 'Operations Lead',
  });
  res.status(200).json(updated);
});

export const evaluateHubRiskHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as EvaluateRiskBody;
  const result = await evaluateHubRiskService(body);
  res.setHeader('X-Data-Origin', result.weather.origin);
  res.setHeader('X-Data-Provenance', result.weather.provenance);
  res.status(200).json(result);
});
