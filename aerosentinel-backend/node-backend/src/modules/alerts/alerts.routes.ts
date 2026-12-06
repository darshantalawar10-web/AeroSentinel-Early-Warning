import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { acknowledgeAlertHandler, listAlertsHandler } from './alerts.controller.js';
import {
  acknowledgeAlertBodySchema,
  alertIdParamsSchema,
  listAlertsQuerySchema,
} from './alerts.schema.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listAlertsQuerySchema }), listAlertsHandler);
router.post(
  '/:id/acknowledge',
  validate({ params: alertIdParamsSchema, body: acknowledgeAlertBodySchema }),
  acknowledgeAlertHandler
);

export default router;
