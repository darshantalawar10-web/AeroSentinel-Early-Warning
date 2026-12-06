import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { getCorrelationGraphHandler, listEventsHandler } from './events.controller.js';
import { correlationGraphQuerySchema, listEventsQuerySchema } from './events.schema.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listEventsQuerySchema }), listEventsHandler);
router.get(
  '/correlations',
  validate({ query: correlationGraphQuerySchema }),
  getCorrelationGraphHandler
);

export default router;
