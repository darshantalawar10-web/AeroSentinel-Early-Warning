import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  getFlightDetailHandler,
  getFlightRisksHandler,
  listLiveTelemetryHandler,
  listFlightsHandler,
} from './flights.controller.js';
import { flightIdParamsSchema, listFlightsQuerySchema } from './flights.schema.js';

const router = Router();

router.use(authenticate);

router.get('/live', listLiveTelemetryHandler);
router.get('/', validate({ query: listFlightsQuerySchema }), listFlightsHandler);
router.get('/:id', validate({ params: flightIdParamsSchema }), getFlightDetailHandler);
router.get('/:id/risks', validate({ params: flightIdParamsSchema }), getFlightRisksHandler);

export default router;
