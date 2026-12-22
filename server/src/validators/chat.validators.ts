import { body, param } from 'express-validator';
import { tools } from '../agent/toolRegistry.js';

const toolNames = new Set(tools.map((tool) => tool.name));

function validDisabledTools(value: unknown): boolean {
  return Array.isArray(value)
    && value.length <= toolNames.size
    && new Set(value).size === value.length
    && value.every((name: unknown) => typeof name === 'string' && toolNames.has(name));
}

const disabledToolsValidator = () => body('disabledTools').isArray().bail()
  .custom(validDisabledTools).withMessage('Disabled tools must contain unique registered tool names');

/** Largest attachment text accepted, in characters. */
export const MAX_ATTACHMENT_CHARS = 50_000;

/** Validates a conversation route identifier. */
export const conversationIdValidators = [
  param('conversationId').isMongoId().withMessage('Invalid conversation id'),
];

/** Validates a trimmed message and the optional conversation it continues. */
export const sendMessageValidators = [
  body('content').isString().bail().trim().isLength({ min: 1, max: 4000 }).withMessage('Message must be 1–4000 characters'),
  body('conversationId').optional().isString().bail().isMongoId().withMessage('Invalid conversation id'),
  body('attachment').optional().isObject().withMessage('Attachment must be an object'),
  body('attachment.name')
    .if((_value, { req }) => req.body.attachment !== undefined)
    .exists()
    .withMessage('Attachment name is required')
    .bail()
    .optional()
    .isString()
    .withMessage('Attachment name must be a string')
    .bail()
    .isLength({ min: 1, max: 255 })
    .withMessage('Attachment name must be 1–255 characters')
    .bail()
    .matches(/\.txt$/i)
    .withMessage('Only plain text (.txt) files are supported'),
  body('attachment.text')
    .if((_value, { req }) => req.body.attachment !== undefined)
    .exists()
    .withMessage('Attachment text is required')
    .bail()
    .optional()
    .isString()
    .withMessage('Attachment text must be a string')
    .bail()
    .isLength({ min: 1, max: MAX_ATTACHMENT_CHARS })
    .withMessage(`Attachment text must be 1–${MAX_ATTACHMENT_CHARS} characters`)
    .bail()
    .custom((value) => typeof value === 'string' && !value.includes('\u0000'))
    .withMessage('Attachment text must not contain a NUL character'),
  disabledToolsValidator().optional(),
];

/** Validates the conversation id and replacement title for a rename request. */
export const renameConversationValidators = [
  param('conversationId').isMongoId().withMessage('Invalid conversation id'),
  body('title').isString().bail().trim().isLength({ min: 1, max: 80 }).withMessage('Title must be 1–80 characters'),
];

/** Validates the conversation id and its replacement disabled-tool list. */
export const conversationToolsValidators = [
  param('conversationId').isMongoId().withMessage('Invalid conversation id'),
  disabledToolsValidator(),
];
