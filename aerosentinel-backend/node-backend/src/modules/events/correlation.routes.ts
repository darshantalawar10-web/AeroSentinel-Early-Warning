import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { getCorrelationGraphHandler } from './events.controller.js';
import { correlationGraphQuerySchema } from './events.schema.js';

const router = Router();

router.use(authenticate);
router.get('/', validate({ query: correlationGraphQuerySchema }), getCorrelationGraphHandler);

export default router;
