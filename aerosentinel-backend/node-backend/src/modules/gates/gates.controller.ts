import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { ListGatesQuery, ReassignGateBody } from './gates.schema.js';
import {
  getGateConflictsService,
  getGateDetailService,
  listGatesService,
  proposeGateReassignmentService,
} from './gates.service.js';

export const listGatesHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListGatesQuery;
  const gates = await listGatesService(query);
  res.status(200).json(gates);
});

export const getGateConflictsHandler = asyncHandler(async (req: Request, res: Response) => {
  const airport = typeof req.query.airport === 'string' ? req.query.airport : undefined;
  const result = await getGateConflictsService(airport);
  res.status(200).json(result);
});

export const getGateDetailHandler = asyncHandler(async (req: Request, res: Response) => {
  const gate = await getGateDetailService(String(req.params.id));
  res.status(200).json(gate);
});

export const proposeGateReassignmentHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as ReassignGateBody;
  const operatorName = req.user?.name ?? 'Operations Lead';
  const result = await proposeGateReassignmentService(
    String(req.params.id),
    body,
    operatorName
  );
  res.status(200).json(result);
});
