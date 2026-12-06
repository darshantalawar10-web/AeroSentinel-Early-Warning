import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  getGateConflictsHandler,
  getGateDetailHandler,
  listGatesHandler,
  proposeGateReassignmentHandler,
} from './gates.controller.js';
import {
  gateConflictsQuerySchema,
  gateIdParamsSchema,
  listGatesQuerySchema,
  reassignGateBodySchema,
} from './gates.schema.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listGatesQuerySchema }), listGatesHandler);
router.get('/conflicts', validate({ query: gateConflictsQuerySchema }), getGateConflictsHandler);
router.get('/:id', validate({ params: gateIdParamsSchema }), getGateDetailHandler);
router.post(
  '/:id/reassign',
  validate({ params: gateIdParamsSchema, body: reassignGateBodySchema }),
  proposeGateReassignmentHandler
);

export default router;
