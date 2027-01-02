import { Router } from 'express';
import type { BriefingController } from '../controller/briefing.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { briefingQueryValidators, briefingSettingsValidators } from '../validators/briefing.validators.js';

/** Creates the authenticated morning briefing routes. */
export function createBriefingRouter(controller: BriefingController): Router {
  const router = Router();

  router.use(requireAuth);
  router.get('/', briefingQueryValidators, validate, controller.get);
  router.put('/', briefingSettingsValidators, validate, controller.saveSettings);

  return router;
}
