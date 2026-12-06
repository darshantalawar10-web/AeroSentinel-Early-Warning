import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  getImpactAnalysisByTriggerHandler,
  listImpactTriggersHandler,
} from './impactAnalysis.controller.js';
import {
  impactTriggerIdParamsSchema,
  listImpactTriggersQuerySchema,
} from './impactAnalysis.schema.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listImpactTriggersQuerySchema }), listImpactTriggersHandler);
router.get('/:id', validate({ params: impactTriggerIdParamsSchema }), getImpactAnalysisByTriggerHandler);

export default router;
