import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { getAnalyticsHandler } from './dashboard.controller.js';
import { dashboardQuerySchema } from './dashboard.schema.js';

const router = Router();

router.use(authenticate);
router.get('/', validate({ query: dashboardQuerySchema }), getAnalyticsHandler);

export default router;
