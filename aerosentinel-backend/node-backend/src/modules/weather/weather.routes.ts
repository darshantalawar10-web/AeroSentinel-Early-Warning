import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  getCurrentWeatherHandler,
  getWeatherForecastHandler,
  getWeatherRisksHandler,
} from './weather.controller.js';
import {
  weatherCurrentQuerySchema,
  weatherForecastQuerySchema,
  weatherRisksQuerySchema,
} from './weather.schema.js';

const router = Router();

router.use(authenticate);

// Supports both /api/weather (frontend alias) and /api/weather/current
router.get('/', validate({ query: weatherCurrentQuerySchema }), getCurrentWeatherHandler);
router.get('/current', validate({ query: weatherCurrentQuerySchema }), getCurrentWeatherHandler);
router.get('/forecast', validate({ query: weatherForecastQuerySchema }), getWeatherForecastHandler);
router.get('/risks', validate({ query: weatherRisksQuerySchema }), getWeatherRisksHandler);

export default router;
