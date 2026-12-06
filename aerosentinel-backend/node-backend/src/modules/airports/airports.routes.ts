import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/errors.js';
import { listAirportsFromDb } from './airports.repository.js';

const router = Router();

router.get(
  '/',
  authenticate,
  asyncHandler(async (_req, res) => {
    const airports = await listAirportsFromDb();
    res.status(200).json(airports);
  })
);

export default router;
