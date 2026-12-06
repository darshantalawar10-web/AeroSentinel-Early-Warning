import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import {
  computeOperationalResponseMetrics,
  transitionWarningResponseService,
} from './earlyWarning.response.js';
import type {
  EvaluateEarlyWarningBody,
  ResponseActionBody,
  SimulationControlBody,
} from './earlyWarning.schema.js';
import {
  controlSimulationService,
  getEarlyWarningStatusService,
  runEarlyWarningCycle,
} from './earlyWarning.service.js';

export const getEarlyWarningStatusHandler = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json(getEarlyWarningStatusService());
});

export const evaluateEarlyWarningHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as EvaluateEarlyWarningBody;
  const cycle = await runEarlyWarningCycle(body.mode, { airport: body.airport });
  res.status(200).json({
    simulation: getEarlyWarningStatusService().simulation,
    cycle,
  });
});

export const simulationControlHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as SimulationControlBody;
  const result = await controlSimulationService(body);
  res.status(200).json(result);
});

export const responseActionHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as ResponseActionBody;
  const statusSnapshot = getEarlyWarningStatusService();
  const record = await transitionWarningResponseService({
    ...body,
    operatorName: req.user?.name ?? 'Authenticated Operator',
    userId: req.user?.id,
    scenarioId: statusSnapshot.simulation.scenarioId,
    scenarioLabel: statusSnapshot.simulation.scenarioName,
  });
  res.status(200).json({
    record,
    metrics: computeOperationalResponseMetrics(record.mode),
  });
});
