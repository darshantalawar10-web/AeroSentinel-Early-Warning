import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/errors.js';
import type { AcknowledgeAlertBody, ListAlertsQuery } from './alerts.schema.js';
import { acknowledgeAlertService, listAlertsService } from './alerts.service.js';

export const listAlertsHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListAlertsQuery;
  const alerts = await listAlertsService(query);
  res.status(200).json(alerts);
});

export const acknowledgeAlertHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as AcknowledgeAlertBody;
  const updated = await acknowledgeAlertService(String(req.params.id), body, {
    id: req.user?.id,
    name: req.user?.name ?? 'Operations Lead',
  });
  res.status(200).json(updated);
});
