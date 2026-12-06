import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  acknowledgeRiskHandler,
  evaluateHubRiskHandler,
  getRiskDetailHandler,
  listRisksHandler,
} from './risks.controller.js';
import {
  acknowledgeRiskBodySchema,
  evaluateRiskBodySchema,
  listRisksQuerySchema,
  riskIdParamsSchema,
} from './risks.schema.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listRisksQuerySchema }), listRisksHandler);
router.post('/evaluate', validate({ body: evaluateRiskBodySchema }), evaluateHubRiskHandler);
router.get('/:id', validate({ params: riskIdParamsSchema }), getRiskDetailHandler);
router.post(
  '/:id/acknowledge',
  validate({ params: riskIdParamsSchema, body: acknowledgeRiskBodySchema }),
  acknowledgeRiskHandler
);

export default router;
