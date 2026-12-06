import { Router } from 'express';
import aiRouter from '../modules/ai/ai.routes.js';
import airportsRouter from '../modules/airports/airports.routes.js';
import alertsRouter from '../modules/alerts/alerts.routes.js';
import authRouter from '../modules/auth/auth.routes.js';
import analyticsRouter from '../modules/dashboard/analytics.routes.js';
import dashboardRouter from '../modules/dashboard/dashboard.routes.js';
import earlyWarningRouter from '../modules/earlyWarning/earlyWarning.routes.js';
import correlationRouter from '../modules/events/correlation.routes.js';
import eventsRouter from '../modules/events/events.routes.js';
import flightsRouter from '../modules/flights/flights.routes.js';
import gatesRouter from '../modules/gates/gates.routes.js';
import impactAnalysisRouter from '../modules/impactAnalysis/impactAnalysis.routes.js';
import risksRouter from '../modules/risks/risks.routes.js';
import weatherRouter from '../modules/weather/weather.routes.js';
import healthRouter from './health.routes.js';

const router = Router();

router.use('/health', healthRouter);
router.use('/auth', authRouter);
router.use('/airports', airportsRouter);
router.use('/flights', flightsRouter);
router.use('/gates', gatesRouter);
router.use('/weather', weatherRouter);
router.use('/risks', risksRouter);
router.use('/alerts', alertsRouter);
router.use('/events', eventsRouter);
router.use('/correlation', correlationRouter);
router.use('/dashboard', dashboardRouter);
router.use('/analytics', analyticsRouter);
router.use('/impact-analysis', impactAnalysisRouter);
router.use('/ai', aiRouter);
router.use('/early-warning', earlyWarningRouter);

export default router;
