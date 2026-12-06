import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { mlHealthHandler, predictDelayHandler, predictRiskHandler } from './ai.controller.js';
import { predictDelayBodySchema, predictRiskBodySchema } from './ai.schema.js';

const router = Router();

router.use(authenticate);

router.get('/health', mlHealthHandler);
router.post('/predict-delay', validate({ body: predictDelayBodySchema }), predictDelayHandler);
router.post('/predict-risk', validate({ body: predictRiskBodySchema }), predictRiskHandler);

export default router;
