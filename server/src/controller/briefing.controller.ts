import type { RequestHandler } from 'express';
import { matchedData } from 'express-validator';
import { BriefingService } from '../services/briefing.service.js';
import type { BriefingResponse } from '../services/briefing.service.js';
import type { BriefingSection, BriefingSettings } from '../models/briefing.model.js';
import { sendSuccess } from '../utils/apiResponse.js';

interface BriefingQuery {
  timezone: string;
  refresh?: string;
  retry?: BriefingSection;
}

/** Serves the signed-in user's briefing settings and private section results. */
export class BriefingController {
  constructor(private readonly briefing: BriefingService = new BriefingService()) {}

  /** Retrieves cached or newly fetched section data for the client's validated timezone. */
  get: RequestHandler = async (req, res) => {
    const { timezone, refresh, retry } = matchedData<BriefingQuery>(req, { locations: ['query'] });
    const response: BriefingResponse = await this.briefing.get(req.userId!, timezone, {
      refresh: refresh === 'true',
      retry,
    });
    sendSuccess(res, 200, 'Briefing retrieved', response);
  };

  /** Saves the user's location and selected briefing sections. */
  saveSettings: RequestHandler = async (req, res) => {
    const settings = matchedData<BriefingSettings>(req, { locations: ['body'] });
    await this.briefing.saveSettings(req.userId!, settings);
    sendSuccess(res, 200, 'Briefing settings saved', { settings });
  };
}
