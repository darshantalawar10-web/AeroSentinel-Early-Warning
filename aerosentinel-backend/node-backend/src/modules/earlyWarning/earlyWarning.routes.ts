import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  evaluateEarlyWarningHandler,
  getEarlyWarningStatusHandler,
  responseActionHandler,
  simulationControlHandler,
} from './earlyWarning.controller.js';
import {
  evaluateEarlyWarningBodySchema,
  responseActionBodySchema,
  simulationControlBodySchema,
} from './earlyWarning.schema.js';

const router = Router();

router.use(authenticate);

router.get('/status', getEarlyWarningStatusHandler);
router.post('/evaluate', validate({ body: evaluateEarlyWarningBodySchema }), evaluateEarlyWarningHandler);
router.post('/simulation/control', validate({ body: simulationControlBodySchema }), simulationControlHandler);
router.post('/response', validate({ body: responseActionBodySchema }), responseActionHandler);

export default router;
