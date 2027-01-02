import { body } from 'express-validator';
import { query } from 'express-validator';
import { BRIEFING_SECTIONS } from '../models/briefing.model.js';

/** Validates private briefing settings. Holiday lookups use an ISO two-letter country code. */
export const briefingSettingsValidators = [
  body('city')
    .isString()
    .bail()
    .trim()
    .isLength({ min: 1, max: 80 })
    .withMessage('City must be 1–80 characters'),
  body('country')
    .isString()
    .bail()
    .trim()
    .isLength({ min: 1, max: 80 })
    .withMessage('Country must be 1–80 characters'),
  body('sections')
    .isArray({ min: 1, max: BRIEFING_SECTIONS.length })
    .withMessage('Choose at least one section')
    .bail()
    .custom((sections: unknown[]) => new Set(sections).size === sections.length)
    .withMessage('Sections must not contain duplicates'),
  body('sections.*')
    .isIn(BRIEFING_SECTIONS)
    .withMessage(`Section must be one of: ${BRIEFING_SECTIONS.join(', ')}`),
  body('country')
    .if((_, { req }) => Array.isArray(req.body.sections) && req.body.sections.includes('holiday'))
    .matches(/^[A-Za-z]{2}$/)
    .withMessage('Country must be a two-letter ISO code when holidays are selected'),
];

/** Validates the requested client timezone and optional refresh action. */
export const briefingQueryValidators = [
  query('timezone')
    .isString()
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Timezone is required')
    .bail()
    .custom((value: string) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    })
    .withMessage('Invalid timezone'),
  query('refresh').optional().isIn(['true', 'false']).withMessage('Refresh must be true or false'),
  query('retry')
    .optional()
    .isIn(BRIEFING_SECTIONS)
    .withMessage(`Retry must be one of: ${BRIEFING_SECTIONS.join(', ')}`),
];